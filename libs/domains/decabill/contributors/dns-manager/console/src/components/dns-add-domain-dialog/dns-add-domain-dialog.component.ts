import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { filter } from 'rxjs';

import {
  DNS_ACCESS_LABELS,
  DNS_ADD_KIND_LABELS,
  DNS_LABEL_MODE_LABELS,
  dnsDomainAddedLabel,
} from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsSubdomainSuggestion } from '../../types/dns-manager.types';
import type { DnsAddedDomain, DnsAddKind, DnsOwnDomainValue } from '../../types/dns-own-domains.types';
import type { DnsChange, DnsChangeFailure, DnsServiceRef } from '../../types/dns-requests.types';
import type { DnsGrantAccess } from '../../types/dns-zones.types';
import {
  areAccountDomainsAllowed,
  areOperatorDomainsAllowed,
  claimableDnsOffers,
  dnsAddKinds,
} from '../../utils/dns-add-kinds.utils';
import { DnsOwnDomainFormComponent } from '../dns-own-domain-form/dns-own-domain-form.component';

/** Adds a domain to a service: a subdomain of an offered zone, an own domain or, for admins, any zone. */
@Component({
  selector: 'decabill-dns-add-domain-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    DnsOwnDomainFormComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './dns-add-domain-dialog.component.html',
})
export class DnsAddDomainDialogComponent {
  private readonly facade = inject(DnsManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly open = model(false);
  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);
  readonly added = output<DnsAddedDomain>();

  readonly title = $localize`:@@dns-manager-addDomain:Add domain`;
  readonly addKindLabel = $localize`:@@dns-manager-addKind:Kind of domain`;
  readonly kindLabels = DNS_ADD_KIND_LABELS;
  readonly modeLabels = DNS_LABEL_MODE_LABELS;
  readonly accessLabels = DNS_ACCESS_LABELS;

  readonly overview = toSignal(this.facade.value$('overview'), { initialValue: null });
  readonly busy = toSignal(this.facade.busy$('domains'), { initialValue: false });
  readonly generating = toSignal(this.facade.busy$('suggestions'), { initialValue: false });
  readonly error = signal<string | null>(null);
  /** Where a refused domain can be found instead (own domain, DNS tab). */
  readonly errorLink = signal<string[] | null>(null);

  readonly addKinds = computed(() => dnsAddKinds(this.overview(), this.adminMode()));
  readonly claimableOffers = computed(() => claimableDnsOffers(this.overview()));
  readonly operatorDomainsAllowed = computed(() => areOperatorDomainsAllowed(this.overview(), this.adminMode()));
  readonly accountDomainsAllowed = computed(() => areAccountDomainsAllowed(this.overview(), this.adminMode()));
  readonly addKind = signal<DnsAddKind>('subdomain');

  readonly claimZoneId = signal('');
  readonly claimLabel = signal('');
  /** Set while the label in the field is a generated one held for this service (cleared once the user edits it). */
  readonly claimHeldUntil = signal<Date | null>(null);
  readonly selectedOffer = computed(
    () => this.claimableOffers().find((offer) => offer.zoneId === this.claimZoneId()) ?? null,
  );
  private isAutomaticSuggestion = false;

  readonly ownDomain = signal<DnsOwnDomainValue | null>(null);

  private readonly zones = toSignal(this.facade.value$('zones'), { initialValue: null });
  readonly adminZones = computed(() =>
    (this.zones() ?? []).filter((zone) => zone.kind === 'customer' || zone.allowCustomerSubdomains),
  );
  readonly adminGrantZoneId = signal('');
  readonly adminGrantZone = computed(
    () => this.adminZones().find((zone) => zone.id === this.adminGrantZoneId()) ?? null,
  );
  readonly adminGrantLabel = signal('');
  readonly adminGrantAccess = signal<DnsGrantAccess>('write');
  private areZonesRequested = false;

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.start());
    });
    this.facade
      .changed$('suggestSubdomain')
      .pipe(takeUntilDestroyed())
      .subscribe((suggestion) => this.fillIn(suggestion));
    this.facade
      .changed$('claimSubdomain')
      .pipe(takeUntilDestroyed())
      .subscribe((grant) => {
        this.finish({ grantId: grant.id }, $localize`:@@dns-manager-claimed:Subdomain added.`);
      });
    this.facade
      .changed$('addZone')
      .pipe(takeUntilDestroyed())
      .subscribe((grant) => this.finish({ grantId: grant.id }, dnsDomainAddedLabel(grant.zone?.status === 'active')));
    this.facade
      .changed$('assignDomain')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        const value = this.ownDomain();

        if (value?.kind === 'existing') {
          this.finish(
            { domainId: value.domainId },
            $localize`:@@dns-manager-domainAssigned:Domain assigned to this service.`,
          );
        }
      });
    this.facade
      .changed$('createGrant')
      .pipe(takeUntilDestroyed())
      .subscribe((grant) => this.finish({ grantId: grant.id }));
    this.facade
      .loaded$('zones')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.adminGrantZoneId.set(this.adminZones()[0]?.id ?? ''));
    this.facade
      .error$('zones')
      .pipe(takeUntilDestroyed())
      .subscribe((error) => {
        if (error) this.error.set(error);
      });
    this.facade
      .refused$('suggestions')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.error.set(message));
    this.facade
      .refused$('domains')
      .pipe(
        takeUntilDestroyed(),
        filter(({ kind }) => kind !== 'removeGrant' && kind !== 'updateGrantAccess'),
      )
      .subscribe((failure) => this.showFailure(failure));
  }

  setAddKind(kind: DnsAddKind): void {
    this.addKind.set(kind);
    this.clearError();

    if (kind === 'grant' && !this.areZonesRequested) {
      this.areZonesRequested = true;
      this.facade.load({ kind: 'zones' });
    }

    this.suggestLabelIfEmpty();
  }

  setClaimZone(zoneId: string): void {
    this.claimZoneId.set(zoneId);
    this.claimLabel.set('');
    this.claimHeldUntil.set(null);
    this.suggestLabelIfEmpty();
  }

  setClaimLabel(label: string): void {
    this.claimLabel.set(label);
    this.claimHeldUntil.set(null);
  }

  /** Fills in a free name and holds it for this service (nothing is created until "Add subdomain"). */
  generateClaimLabel(isAutomatic = false): void {
    if (!this.claimZoneId()) return;

    this.isAutomaticSuggestion = isAutomatic;
    this.clearError();
    this.facade.change({ kind: 'suggestSubdomain', service: this.service(), zoneId: this.claimZoneId() });
  }

  submitClaim(): void {
    const label = this.claimLabel().trim();

    if (!this.claimZoneId() || !label) return;

    this.change({ kind: 'claimSubdomain', service: this.service(), zoneId: this.claimZoneId(), label });
  }

  /** Assigns a domain the customer already has, or adds a new one and assigns it. */
  submitOwnDomain(): void {
    const value = this.ownDomain();

    if (!value) return;

    const adminMode = this.adminMode();
    const service = this.service();

    this.change(
      value.kind === 'existing'
        ? { kind: 'assignDomain', domainId: value.domainId, service, adminMode }
        : { kind: 'addZone', service, name: value.name, dnsAccountId: value.dnsAccountId, adminMode },
    );
  }

  submitAdminGrant(): void {
    if (!this.adminGrantZoneId()) return;

    this.change({
      kind: 'createGrant',
      service: this.service(),
      zoneId: this.adminGrantZoneId(),
      label: this.adminGrantLabel().trim() || null,
      access: this.adminGrantAccess(),
    });
  }

  /** Every opening starts anew, on the first kind this user may add. */
  private start(): void {
    this.claimZoneId.set(this.claimableOffers()[0]?.zoneId ?? '');
    this.claimLabel.set('');
    this.claimHeldUntil.set(null);
    this.ownDomain.set(null);
    this.adminGrantZoneId.set('');
    this.adminGrantLabel.set('');
    this.adminGrantAccess.set(this.overview()?.limits.defaultAccess ?? 'write');
    this.areZonesRequested = false;
    this.setAddKind(this.addKinds()[0] ?? 'subdomain');
  }

  /**
   * Subdomain kind with an empty name: fill in a generated one right away (zones that only allow chosen names excepted).
   * Unused holds simply expire.
   */
  private suggestLabelIfEmpty(): void {
    if (
      this.addKind() === 'subdomain' &&
      !this.claimLabel().trim() &&
      this.selectedOffer()?.labelMode !== 'custom' &&
      !this.generating()
    ) {
      this.generateClaimLabel(true);
    }
  }

  /** Ignores stale answers (zone changed) and, for the automatic fill, keeps names the user typed meanwhile. */
  private fillIn({ zoneId, label, expiresAt }: DnsSubdomainSuggestion): void {
    if (zoneId !== this.claimZoneId() || (this.isAutomaticSuggestion && this.claimLabel().trim())) return;

    this.claimLabel.set(label);
    this.claimHeldUntil.set(new Date(expiresAt));
  }

  private finish(added: DnsAddedDomain, message?: string): void {
    this.open.set(false);

    if (message) this.notify.success(message);

    this.added.emit(added);
  }

  private showFailure({ message, link }: DnsChangeFailure): void {
    if (!this.open()) {
      this.notify.error(message);

      return;
    }

    this.error.set(message);
    this.errorLink.set(this.adminMode() ? null : link);
  }

  private change(change: DnsChange): void {
    if (this.busy()) return;

    this.clearError();
    this.facade.change(change);
  }

  private clearError(): void {
    this.error.set(null);
    this.errorLink.set(null);
  }

  private service(): DnsServiceRef {
    return { subscriptionId: this.subscriptionId(), itemId: this.itemId() };
  }
}
