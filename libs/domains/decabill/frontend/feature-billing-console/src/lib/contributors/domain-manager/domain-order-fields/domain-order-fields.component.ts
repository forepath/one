import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EmbeddedViewRef,
  TemplateRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CART_SECRET_PLACEHOLDER,
  CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY,
  CustomerCloudAccountsService,
  CustomerDnsAccountsService,
  type CustomerCloudAccountChoice,
  type CustomerDnsAccount,
  type ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { MODAL_TRANSITION_MS } from '@forepath/shared/frontend/util-modal-flow';
import { forkJoin, map, of, type Subscription } from 'rxjs';

import type { OrderPlanFieldsContext, OrderPlanFieldsState } from '../../contributor-ui.types';
import { DomainContactModalComponent } from '../domain-contact-modal/domain-contact-modal.component';
import { DOMAIN_CONFIG } from '../domain-manager.constants';
import { domainErrorMessage } from '../domain-manager.errors';
import {
  DOMAIN_ACTIONS,
  type DomainAction,
  type DomainCheck,
  type DomainContact,
  type DomainTld,
} from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';
import { domainActionLabel, domainAvailabilityLabel, parseNameservers } from '../registered-domains.util';

import {
  domainCheckNames,
  domainOrderConfig,
  domainOrderFromConfig,
  domainOrderNameserversValid,
  domainTldOf,
  emptyDomainOrder,
  isDomainOrderable,
  missingContactFields,
  type DomainOrderForm,
} from './domain-order.util';

type ContactRole = 'owner' | 'admin' | 'tech' | 'billing';

/**
 * Domain step of the order wizard: register, transfer or connect a domain from an own registrar account, with its
 * contacts and nameservers. The wizard shows the price and puts the order into the cart like every other plan.
 */
@Component({
  selector: 'framework-domain-order-fields',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    DomainContactModalComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
  ],
  templateUrl: './domain-order-fields.component.html',
})
export class DomainOrderFieldsComponent {
  private readonly service = inject(RegisteredDomainsService);
  private readonly cloudAccounts = inject(CustomerCloudAccountsService);
  private readonly dnsAccountsService = inject(CustomerDnsAccountsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly context = input.required<OrderPlanFieldsContext>();

  readonly actionLabel = domainActionLabel;
  readonly availabilityLabel = domainAvailabilityLabel;
  readonly searchPlaceholder = $localize`:@@featureDomains-namePlaceholder:example.com or just example`;
  readonly roleFields: ReadonlyArray<{ key: Exclude<ContactRole, 'owner'>; label: string }> = [
    { key: 'admin', label: $localize`:@@featureDomains-roleAdmin:Administrative` },
    { key: 'tech', label: $localize`:@@featureDomains-roleTech:Technical` },
    { key: 'billing', label: $localize`:@@featureDomains-roleBilling:Billing` },
  ];

  readonly form = signal<DomainOrderForm>(emptyDomainOrder());
  readonly plan = computed(() => this.context().plan);
  readonly tlds = signal<DomainTld[]>([]);
  readonly accounts = signal<CustomerCloudAccountChoice[]>([]);
  readonly dnsAccounts = signal<CustomerDnsAccount[]>([]);
  readonly contacts = signal<DomainContact[]>([]);
  readonly connectable = signal<Array<{ name: string }>>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  /** Search text; the chosen domain is `form().name`. */
  readonly query = signal('');
  readonly results = signal<DomainCheck[]>([]);
  readonly checking = signal(false);
  readonly otherContacts = signal(false);

  readonly contactOpen = signal(false);
  readonly editingContact = signal<DomainContact | null>(null);
  /** Field a new contact is put into. */
  private contactRole: ContactRole = 'owner';
  private readonly contactDialog = viewChild.required<TemplateRef<unknown>>('contactDialog');
  private contactDialogView: EmbeddedViewRef<unknown> | null = null;
  private loadRequest?: Subscription;

  readonly accountMode = computed(() => this.plan().customerCloudAccountMode ?? 'prohibited');
  readonly dnsAccountMode = computed(() => this.plan().customerDnsAccountMode ?? 'prohibited');
  /** The plan needs an own registrar account and there is none. */
  readonly accountMissing = computed(
    () => !this.loading() && this.accountMode() === 'required' && this.accounts().length === 0,
  );
  readonly dnsAccountMissing = computed(
    () =>
      this.dnsAccountMode() === 'required' &&
      this.dnsAccounts().length === 0 &&
      this.form().nameserverMode === 'zone' &&
      !this.loading(),
  );
  readonly actions = computed<DomainAction[]>(() => {
    const capabilities = this.tlds().flatMap(({ registrars }) => registrars.map((entry) => entry.capabilities));

    return DOMAIN_ACTIONS.filter((action) =>
      action === 'connect'
        ? !!this.form().accountId
        : capabilities.some((entry) => (action === 'transfer' ? entry.transferIn : entry.register)),
    );
  });

  readonly chosen = computed(() => this.results().find((result) => result.name === this.form().name) ?? null);
  /** Registrar the order goes to: its capabilities and required contact details count. */
  private readonly registrar = computed(() => {
    const tld = domainTldOf(this.form().name, this.tlds());
    const accountProvider = this.accounts().find(({ id }) => id === this.form().accountId)?.providerId;
    const id = accountProvider ?? this.chosen()?.registrar?.id;

    return tld?.registrars.find((entry) => entry.id === id) ?? tld?.registrars[0] ?? null;
  });
  readonly contactFields = computed(() =>
    this.form().action === 'connect' ? [] : (this.registrar()?.contactFields ?? []),
  );
  readonly privacyOffered = computed(
    () => this.form().action !== 'connect' && this.registrar()?.capabilities.privacy === true,
  );
  readonly missingFields = computed(() =>
    missingContactFields(
      this.contacts().find(({ id }) => id === this.form().owner),
      this.contactFields(),
    ),
  );
  readonly nameserversInvalid = computed(
    () => !!this.form().nameservers.trim() && !domainOrderNameserversValid(this.form()),
  );
  private readonly storedName = computed(() => domainOrderFromConfig(this.context().config ?? {}).name);
  readonly nameChosen = computed(() => {
    const { action, name } = this.form();
    const chosen = this.chosen();

    if (!name) return false;

    // A stored line keeps its domain without another check; the server checks again anyway.
    return (
      action === 'connect' || (chosen ? isDomainOrderable(action, chosen.availability) : name === this.storedName())
    );
  });
  readonly valid = computed(() => {
    const form = this.form();

    return (
      !this.loading() &&
      this.nameChosen() &&
      (this.accountMode() !== 'required' || !!form.accountId) &&
      (form.action === 'connect' || (!!form.owner && this.missingFields().length === 0)) &&
      (form.action !== 'transfer' || !!form.authCode.trim()) &&
      domainOrderNameserversValid(form) &&
      !this.dnsAccountMissing()
    );
  });
  readonly authCodeStored = computed(() => this.form().authCode === CART_SECRET_PLACEHOLDER);

  private readonly state = computed<OrderPlanFieldsState>(() => {
    const form = this.form();

    return {
      valid: this.valid(),
      requestedConfig: domainOrderConfig(form, this.privacyOffered()),
      pricingConfig: this.nameChosen()
        ? {
            [DOMAIN_CONFIG.domain]: form.name,
            [DOMAIN_CONFIG.action]: form.action,
            ...(form.accountId ? { [CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY]: form.accountId } : {}),
          }
        : null,
      summary: this.summary(form),
    };
  });

  constructor() {
    effect(() => {
      const context = this.context();

      untracked(() => this.start(context));
    });
    effect(() => {
      const state = this.state();

      untracked(() => this.context().changed(state));
    });
    this.destroyRef.onDestroy(() => this.contactDialogView?.destroy());
  }

  set(change: Partial<DomainOrderForm>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  setRole(role: ContactRole, contactId: string): void {
    this.set({ [role]: contactId });
  }

  chooseAccount(accountId: string): void {
    const action = this.form().action === 'connect' && !accountId ? 'register' : this.form().action;

    this.set({ accountId, action, name: '' });
    this.results.set([]);
    this.loadConnectable();
  }

  chooseAction(action: string): void {
    this.set({ action: action as DomainAction, name: '' });
    this.results.set([]);
    this.loadConnectable();
  }

  check(): void {
    const names = domainCheckNames(this.query(), this.tlds());
    const { accountId, action } = this.form();

    if (names.length === 0 || this.checking()) return;

    this.checking.set(true);
    this.error.set(null);
    this.service
      .check(this.plan().id, names, accountId || undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (results) => {
          this.checking.set(false);
          this.results.set(results);
          this.set({ name: results.find((entry) => isDomainOrderable(action, entry.availability))?.name ?? '' });
        },
        error: (error: unknown) => {
          this.checking.set(false);
          this.error.set(domainErrorMessage(error));
        },
      });
  }

  orderable(result: DomainCheck): boolean {
    return isDomainOrderable(this.form().action, result.availability);
  }

  /** The dialog opens next to the wizard, which steps aside meanwhile (dialogs do not stack). */
  openContact(role: ContactRole, contact: DomainContact | null): void {
    const { dialogHost, dialogToggled } = this.context();

    this.contactRole = role;
    this.editingContact.set(contact);
    this.contactDialogView ??= dialogHost.createEmbeddedView(this.contactDialog());
    dialogToggled(true);
    setTimeout(() => this.contactOpen.set(true), MODAL_TRANSITION_MS);
  }

  onContactOpenChange(open: boolean): void {
    this.contactOpen.set(open);

    if (!open) this.context().dialogToggled(false);
  }

  editOwner(): void {
    this.openContact('owner', this.contacts().find(({ id }) => id === this.form().owner) ?? null);
  }

  onContactSaved(contact: DomainContact): void {
    this.contacts.update((contacts) =>
      contacts.some(({ id }) => id === contact.id)
        ? contacts.map((entry) => (entry.id === contact.id ? contact : entry))
        : [...contacts, contact],
    );
    this.set({ [this.contactRole]: contact.id });
  }

  toggleOtherContacts(on: boolean): void {
    this.otherContacts.set(on);

    if (!on) this.set({ admin: '', tech: '', billing: '' });
  }

  private summary(form: DomainOrderForm): OrderPlanFieldsState['summary'] {
    const account = this.accounts().find(({ id }) => id === form.accountId);
    const owner = this.contacts().find(({ id }) => id === form.owner);
    const external = form.nameserverMode === 'external';

    return [
      { label: $localize`:@@featureDomains-colDomain:Domain`, value: form.name },
      { label: $localize`:@@featureDomains-orderAction:Order`, value: domainActionLabel(form.action) },
      ...(this.accounts().length > 0
        ? [
            {
              label: $localize`:@@featureDomains-orderAt:Order at`,
              value: account?.name ?? $localize`:@@featureDomains-orderAtOurs:Our registrar`,
            },
          ]
        : []),
      ...(owner && form.action !== 'connect'
        ? [{ label: $localize`:@@featureDomains-roleOwner:Owner`, value: owner.label }]
        : []),
      {
        label: $localize`:@@featureDomains-nameservers:Nameservers`,
        value: external
          ? parseNameservers(form.nameservers).join(', ')
          : $localize`:@@featureDomains-dnsModeZone:Manage DNS here`,
      },
    ];
  }

  private start({ plan, config }: OrderPlanFieldsContext): void {
    this.form.set(config ? domainOrderFromConfig(config) : emptyDomainOrder());
    this.query.set(this.form().name);
    this.otherContacts.set(!!(this.form().admin || this.form().tech || this.form().billing));
    this.results.set([]);
    this.connectable.set([]);
    this.checking.set(false);
    this.error.set(null);
    this.loading.set(true);
    this.loadRequest?.unsubscribe();
    this.loadRequest = forkJoin({
      contacts: this.service.contacts(),
      tlds: this.service.tlds(plan.id),
      accounts:
        plan.serviceTypeId && this.accountMode() !== 'prohibited'
          ? this.cloudAccounts.choices(plan.serviceTypeId)
          : of([]),
      dnsAccounts:
        this.dnsAccountMode() !== 'prohibited'
          ? this.dnsAccountsService
              .list({ limit: 200 })
              .pipe(map(({ items }) => items.filter((entry) => entry.isActive && entry.status === 'valid')))
          : of([]),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (loaded) => {
          this.contacts.set(loaded.contacts);
          this.tlds.set(loaded.tlds);
          this.accounts.set(loaded.accounts);
          this.dnsAccounts.set(loaded.dnsAccounts);
          this.applyLoaded(plan);
          this.loading.set(false);
          this.loadConnectable();
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(domainErrorMessage(error));
        },
      });
  }

  /** Keeps stored choices that still exist; required accounts and the owner are preselected. */
  private applyLoaded(plan: ServicePlanResponse): void {
    const form = this.form();
    const pick = (stored: string, entries: Array<{ id: string }>, required: boolean): string =>
      entries.some(({ id }) => id === stored) ? stored : required ? (entries[0]?.id ?? '') : '';

    this.set({
      owner: pick(form.owner, this.contacts(), true),
      accountId: pick(form.accountId, this.accounts(), plan.customerCloudAccountMode === 'required'),
      dnsAccountId: pick(form.dnsAccountId, this.dnsAccounts(), plan.customerDnsAccountMode === 'required'),
    });

    if (!this.actions().includes(this.form().action) && this.actions().length > 0) {
      this.set({ action: this.actions()[0] });
    }
  }

  private loadConnectable(): void {
    const { accountId, action } = this.form();

    this.connectable.set([]);

    if (action !== 'connect' || !accountId) return;

    this.checking.set(true);
    this.service
      .connectable(accountId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (domains) => {
          this.checking.set(false);

          if (this.form().accountId === accountId) this.connectable.set(domains);
        },
        error: (error: unknown) => {
          this.checking.set(false);
          this.error.set(domainErrorMessage(error));
        },
      });
  }
}
