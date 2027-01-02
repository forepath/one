import { formatDate, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  LOCALE_ID,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterModule } from '@angular/router';
import {
  formatPublicOfferingAmount,
  formatPublicOfferingPrice,
  PublicPlanBuilderService,
  type PublicPlanBuilderAddon,
  type PublicPlanBuilderOptions,
  type PublicPlanBuilderOptionsParams,
  type PublicPlanBuilderOsImage,
  type PublicPlanBuilderServerType,
  type PublicPlanEstimate,
  type PublicPlanEstimateRequest,
  type PublicServicePlanOffering,
} from '@forepath/decabill/frontend/data-access-portal';
import { LandingCurrencyService } from '@forepath/shared/frontend/feature-landingpage';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';
import { datacenterCityOf } from '@forepath/shared/frontend/util-provisioning-geography';
import { catchError, delay, filter, map, of, startWith, switchMap } from 'rxjs';

import { cityLabel } from '../../locations/city-label';
import { localizeAddonDescription, localizeAddonField, localizeAddonName } from '../../shared/addon-fields';
import { billingIntervalSuffix } from '../../shared/billing-interval';
import { OPERATING_SYSTEMS } from '../../shared/operating-systems/operating-systems.data';
import { injectPlans } from '../../shared/plans';
import { buildOrderUrl, injectPortalBaseUrl } from '../../shared/portal-links';
import { SpirdeAppPickerComponent } from '../app-picker/app-picker.component';

interface Loadable<T> {
  /** `rejected`: the selection cannot be ordered (e.g. the server is sold out in the region). */
  state: 'loading' | 'failed' | 'rejected' | 'ready';
  value: T | null;
}

/** Images of one distribution, newest first. */
interface OperatingSystemChoice {
  id: string;
  name: string;
  /** Path of the mark; null for distributions without one. */
  logo: string | null;
  images: PublicPlanBuilderOsImage[];
  /** Image the choice stands for: the chosen one, else the newest. */
  current: PublicPlanBuilderOsImage;
}

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((id) => b.has(id));
/** Plans may offer every server of the provider: more than this many are a list instead of tiles. */
const MAX_SERVER_TILES = 12;
const APPLICATION_STORE = 'application-store';
const LOADING = { state: 'loading', value: null } as const;
const FAILED = { state: 'failed', value: null } as const;
const REJECTED = { state: 'rejected', value: null } as const;

/** Puts a server together from the public plans and shows what it costs, with the pricing of real orders. */
@Component({
  selector: 'framework-spirde-cloud-builder',
  standalone: true,
  imports: [FpcButtonComponent, RouterModule, SpirdeAppPickerComponent],
  templateUrl: './cloud-builder.component.html',
  styleUrl: './cloud-builder.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeCloudBuilderComponent {
  private readonly builder = inject(PublicPlanBuilderService);
  private readonly landingCurrency = inject(LandingCurrencyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly portalBaseUrl = injectPortalBaseUrl();
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly plans = injectPlans();
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly planId = signal<string | null>(this.query.get('plan'));
  /** Function the visitor came for (`?feature=`, or the Application Store with `?app=`): its add-on starts switched on. */
  private readonly wantedFeature = this.query.get('app') ? APPLICATION_STORE : this.query.get('feature');
  /** Plans that turned out not to offer it, until the visitor picks a plan. */
  private readonly plansWithoutFeature = new Set<string>();
  private searchPlan = !!this.wantedFeature && !this.planId();
  readonly customerCloud = signal(false);
  private readonly provider = signal<string | null>(null);
  private readonly region = signal<string | null>(null);
  readonly serverType = signal<string | null>(null);
  /** Image the visitor picked; counts while the plan offers it for the server. */
  readonly osImageChoice = signal<string | null>(null);
  /** Add-ons the visitor switched on or off; the others follow the suggestion of the plan (free ones are on). */
  private readonly addonChoices = signal<ReadonlyMap<string, boolean>>(new Map());
  /** Choices for the order fields of the add-ons (add-on id, field, value). */
  private readonly fieldChoices = signal<Readonly<Record<string, Record<string, string>>>>({});
  readonly apps = signal<string[]>(this.query.getAll('app'));
  private readonly attempt = signal(0);

  readonly options = signal<Loadable<PublicPlanBuilderOptions>>(LOADING);
  readonly estimate = signal<Loadable<PublicPlanEstimate>>(LOADING);

  /** Images of the plan that exist for the processor of the chosen server. */
  private readonly osImages = computed<readonly PublicPlanBuilderOsImage[]>(() => {
    const options = this.options().value;
    const architecture = options?.serverTypes.find((type) => type.id === this.serverType())?.architecture;

    return (options?.osImages ?? []).filter(
      (image) => !architecture || !image.architectures.length || image.architectures.includes(architecture),
    );
  });

  /** Chosen operating system: the visitor's pick, else the one of the plan; null when there is no choice. */
  readonly osImage = computed<string | null>(() => {
    const offered = this.osImages().map((image) => image.id);
    const wanted = [this.osImageChoice(), this.options().value?.osImage];

    return wanted.find((id): id is string => !!id && offered.includes(id)) ?? offered[0] ?? null;
  });

  readonly operatingSystems = computed<OperatingSystemChoice[]>(() => {
    const images = this.osImages();
    const chosen = this.osImage();
    // Same order as everywhere on the site, unknown distributions last.
    const rank = (id: string): number =>
      OPERATING_SYSTEMS.findIndex((system) => system.id === id) + 1 || OPERATING_SYSTEMS.length + 1;
    const distributions = [...new Set(images.map((image) => image.distribution))].sort((a, b) => rank(a) - rank(b));

    return distributions.map((id) => {
      const system = OPERATING_SYSTEMS.find((entry) => entry.id === id);
      const own = images.filter((image) => image.distribution === id);

      return {
        id,
        name: system?.name ?? own[0].label.replace(own[0].version, '').trim(),
        logo: system?.logo ?? null,
        images: own,
        current: own.find((image) => image.id === chosen) ?? own[0],
      };
    });
  });

  /** Versions of the chosen distribution; null when there is no choice. */
  readonly systemVersions = computed(
    () => this.operatingSystems().find((system) => system.current.id === this.osImage())?.images ?? null,
  );

  /** Chosen optional add-ons, limited to what the plan offers with the current provider and operating system. */
  readonly addonIds = computed<ReadonlySet<string>>(
    () => {
      const choices = this.addonChoices();

      return new Set(
        (this.options().value?.addons ?? [])
          .filter(
            (addon) =>
              !addon.mandatory &&
              this.fitsOsImage(addon) &&
              (choices.get(addon.id) ?? (addon.preselected || this.isWanted(addon))),
          )
          .map((addon) => addon.id),
      );
      // Same add-ons, same price: another operating system alone does not ask for a new one.
    },
    { equal: sameIds },
  );

  readonly addonName = localizeAddonName;
  readonly addonDescription = localizeAddonDescription;

  /** Order fields of the active add-ons in the page language, with the current choice. */
  readonly addonFields = computed(() => {
    const choices = this.fieldChoices();

    return (this.options().value?.addons ?? [])
      .filter((addon) => this.isActive(addon))
      .flatMap((addon) =>
        addon.fields.map((field) => ({
          ...localizeAddonField(field),
          id: `builder-${addon.id}-${field.key}`,
          addonId: addon.id,
          addonName: localizeAddonName(addon.name),
          value: choices[addon.id]?.[field.key] ?? field.defaultValue ?? '',
        })),
      );
  });

  readonly hasApplicationStore = computed(
    () =>
      this.options().value?.addons.some(
        (addon) => addon.feature === APPLICATION_STORE && (addon.mandatory || this.addonIds().has(addon.id)),
      ) ?? false,
  );

  /** The plan does not offer the function the visitor came for. */
  readonly wantedMissing = computed(() => {
    const { state, value } = this.options();

    return state === 'ready' && !!this.wantedFeature && !!value && !value.addons.some((addon) => this.isWanted(addon));
  });

  /** Size of the chosen server; unknown when the customer brings the server. */
  readonly serverSize = computed(
    () => this.options().value?.serverTypes.find((type) => type.id === this.serverType()) ?? null,
  );

  readonly plan = computed(() => this.plans.plans().find((plan) => plan.id === this.planId()) ?? null);
  readonly intervalSuffix = computed(() => {
    const options = this.options().value;

    return options ? billingIntervalSuffix(options.billingIntervalType, options.billingIntervalValue) : '';
  });

  readonly serversAsList = computed(() => (this.options().value?.serverTypes.length ?? 0) > MAX_SERVER_TILES);

  readonly providerName = computed(() => {
    const options = this.options().value;

    return options?.providers.find((provider) => provider.id === options.provider)?.name ?? '';
  });

  /** Nothing to choose from: no server of the plan is available in the region. */
  readonly soldOut = computed(() => {
    const { state, value } = this.options();

    return (
      state === 'ready' &&
      !!value?.allowCustomerServerTypeSelection &&
      !value.customerCloud &&
      !value.serverTypesUnavailable &&
      !value.serverTypes.length
    );
  });

  readonly orderUrl = computed(() => {
    const options = this.options().value;

    return options
      ? buildOrderUrl(this.portalBaseUrl, {
          planId: options.planId,
          provider: options.allowCustomerProviderSelection ? options.provider : null,
          region: options.allowCustomerLocationSelection ? options.region : null,
          serverType: options.allowCustomerServerTypeSelection ? this.serverType() : null,
          osImage: this.osImage(),
          addonIds: [...this.addonIds()],
          addonConfigs: this.chosenFields(options.addons),
        })
      : buildOrderUrl(this.portalBaseUrl);
  });

  private readonly optionsRequest = computed(() => {
    const planId = this.plan()?.id;

    if (!planId) {
      return null;
    }

    const params: PublicPlanBuilderOptionsParams = {
      provider: this.provider() ?? undefined,
      region: this.region() ?? undefined,
      customerCloud: this.customerCloud(),
      currency: this.landingCurrency.selected() ?? undefined,
    };

    return { planId, params, attempt: this.attempt() };
  });

  private readonly estimateRequest = computed(() => {
    const { state, value: options } = this.options();

    if (state !== 'ready' || !options || this.soldOut()) {
      return null;
    }

    const request: PublicPlanEstimateRequest = {
      provider: options.allowCustomerProviderSelection ? (options.provider ?? undefined) : undefined,
      region: options.allowCustomerLocationSelection ? (options.region ?? undefined) : undefined,
      serverType: options.allowCustomerServerTypeSelection ? (this.serverType() ?? undefined) : undefined,
      addonIds: [...this.addonIds()],
      customerCloud: options.customerCloud,
      currency: options.currency,
    };

    return { planId: options.planId, request, attempt: this.attempt() };
  });

  constructor() {
    // The first plan until the visitor picks one (also when a linked plan is gone).
    effect(() => {
      const plans = this.plans.plans();

      if (plans.length && !plans.some((plan) => plan.id === untracked(this.planId))) {
        this.planId.set(plans[0].id);
      }
    });

    if (!this.isBrowser) {
      return;
    }

    toObservable(this.optionsRequest)
      .pipe(
        filter((request) => request !== null),
        switchMap(({ planId, params }) =>
          this.builder.getOptions(planId, params).pipe(
            map((value): Loadable<PublicPlanBuilderOptions> => ({ state: 'ready', value })),
            startWith(LOADING),
            catchError(() => of(FAILED)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((options) => this.applyOptions(options));

    toObservable(this.estimateRequest)
      .pipe(
        // Quick changes (add-ons) are one request; the shown price is marked as outdated until then.
        switchMap((request) => {
          this.estimate.set(LOADING);

          return of(request).pipe(delay(250));
        }),
        filter((request) => request !== null),
        switchMap(({ planId, request }) =>
          this.builder.estimate(planId, request).pipe(
            map((value): Loadable<PublicPlanEstimate> => ({ state: 'ready', value })),
            catchError((error: HttpErrorResponse) => of(error.status === 400 ? REJECTED : FAILED)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((estimate) => this.estimate.set(estimate));
  }

  selectPlan(plan: PublicServicePlanOffering): void {
    this.searchPlan = false;
    this.planId.set(plan.id);
    this.customerCloud.set(false);
    this.resetInfrastructure();
    this.addonChoices.set(new Map());
  }

  selectPlace(customerCloud: boolean): void {
    this.customerCloud.set(customerCloud);
    this.resetInfrastructure();
  }

  selectProvider(id: string): void {
    this.resetInfrastructure();
    this.provider.set(id);
  }

  selectRegion(id: string): void {
    this.region.set(id);
  }

  toggleAddon(id: string): void {
    const selected = this.addonIds().has(id);

    this.addonChoices.update((choices) => new Map(choices).set(id, !selected));
  }

  /** Whether the add-on runs on the chosen operating system. */
  fitsOsImage(addon: PublicPlanBuilderAddon): boolean {
    const osImage = this.osImage();

    return !osImage || !addon.incompatibleOsImages?.includes(osImage);
  }

  isActive(addon: PublicPlanBuilderAddon): boolean {
    return addon.mandatory || this.addonIds().has(addon.id);
  }

  chooseField(addonId: string, key: string, value: string): void {
    this.fieldChoices.update((choices) => ({ ...choices, [addonId]: { ...choices[addonId], [key]: value } }));
  }

  retry(): void {
    if (this.plans.plans().length) {
      this.attempt.update((attempt) => attempt + 1);
    } else {
      this.plans.reload();
    }
  }

  price(amount: number, currency: string): string {
    return formatPublicOfferingAmount(amount, currency, this.locale);
  }

  serverLabel(type: PublicPlanBuilderServerType, currency: string): string {
    const size = `${type.name}, ${type.cores} vCPU, ${type.memory} GB RAM, ${type.disk} GB`;

    return type.priceGross === null
      ? size
      : `${size}, ${this.price(type.priceGross, currency)} ${this.intervalSuffix()}`;
  }

  dateLabel(value: string): string {
    return formatDate(value, 'mediumDate', this.locale);
  }

  planPrice(plan: PublicServicePlanOffering): string | null {
    const { amount, currency, prefix } = formatPublicOfferingPrice(plan);

    if (amount === null) {
      return null;
    }

    const price = this.price(amount, currency);

    return prefix ? $localize`:@@featureSpirde-builder-from:from ${price}:PRICE:` : price;
  }

  planInterval(plan: PublicServicePlanOffering): string {
    return billingIntervalSuffix(plan.billingIntervalType, plan.billingIntervalValue);
  }

  regionLabel(region: PublicPlanBuilderOptions['regions'][number], provider: string | null): string {
    const city = provider ? datacenterCityOf(provider, region.id) : null;

    return city ? `${cityLabel(city, this.locale)} (${region.id})` : region.name;
  }

  private isWanted(addon: PublicPlanBuilderAddon): boolean {
    return !!addon.feature && addon.feature === this.wantedFeature;
  }

  private chosenFields(addons: readonly PublicPlanBuilderAddon[]): Record<string, Record<string, string>> {
    const choices = this.fieldChoices();

    return Object.fromEntries(
      addons.filter((addon) => this.isActive(addon) && choices[addon.id]).map((addon) => [addon.id, choices[addon.id]]),
    );
  }

  /** Next plan to look at for the wanted function; back to the first one when no plan offers it. */
  private nextPlanFor(value: PublicPlanBuilderOptions): string | null {
    if (!this.searchPlan || value.addons.some((addon) => this.isWanted(addon))) {
      return null;
    }

    const plans = this.plans.plans();

    this.plansWithoutFeature.add(value.planId);

    const next = plans.find((plan) => !this.plansWithoutFeature.has(plan.id));

    this.searchPlan = !!next;

    return (next ?? plans[0])?.id ?? null;
  }

  private resetInfrastructure(): void {
    this.provider.set(null);
    this.region.set(null);
    this.serverType.set(null);
  }

  private applyOptions(options: Loadable<PublicPlanBuilderOptions>): void {
    const { state, value } = options;
    const nextPlan = value ? this.nextPlanFor(value) : null;

    if (nextPlan && nextPlan !== value?.planId) {
      this.planId.set(nextPlan);

      return;
    }

    if (value) {
      // Keep the server type while it is still on offer (it differs per provider and region).
      if (!value.serverTypes.some((type) => type.id === this.serverType())) {
        this.serverType.set(value.serverType);
      }
    }

    // Until the new choices are here the former ones of the plan stay visible (no jumping page, focus is kept).
    this.options.update((previous) => ({
      state,
      value: value ?? (previous.value?.planId === this.planId() ? previous.value : null),
    }));
  }
}
