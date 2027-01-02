import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type EmbeddedViewRef,
  inject,
  input,
  linkedSignal,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  ORDER_PROVIDER_ACCOUNT_KEY,
  type OrderPlanFieldsContext,
  type OrderPlanFieldsState,
} from '@forepath/decabill/frontend/util-contributor-host';
import { FpcAlertComponent, FpcEmptyStateComponent } from '@forepath/shared/frontend/ui-components';
import { MODAL_TRANSITION_MS } from '@forepath/shared/frontend/util-modal-flow';

import { DOMAIN_CONFIG } from '../../constants/domain-manager.constants';
import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import type { DomainAction, DomainCheck, DomainContact, DomainContactRole } from '../../types/domain-manager.types';
import type { DomainContactRequest, DomainOrderForm } from '../../types/domain-order.types';
import {
  areOrderNameserversValid,
  createDomainOrder,
  domainOrderConfig,
  domainOrderFromConfig,
  findDomainTld,
  isDomainOrderable,
  listDomainCheckNames,
  listDomainOrderActions,
  listDomainOrderSummary,
  listMissingContactFields,
} from '../../utils/domain-order.utils';
import { DomainContactModalComponent } from '../domain-contact-modal/domain-contact-modal.component';
import { DomainOrderContactsComponent } from '../domain-order-contacts/domain-order-contacts.component';
import { DomainOrderDnsComponent } from '../domain-order-dns/domain-order-dns.component';
import { DomainOrderNameComponent } from '../domain-order-name/domain-order-name.component';

/**
 * Domain step of the order wizard: register, transfer or connect a domain from an own registrar account, with its
 * contacts and nameservers. The wizard shows the price and puts the order into the cart like every other plan.
 */
@Component({
  selector: 'decabill-domain-order-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DomainContactModalComponent,
    DomainOrderContactsComponent,
    DomainOrderDnsComponent,
    DomainOrderNameComponent,
    FpcAlertComponent,
    FpcEmptyStateComponent,
  ],
  templateUrl: './domain-order-fields.component.html',
  host: { class: 'd-block' },
})
export class DomainOrderFieldsComponent {
  private readonly facade = inject(DomainManagerFacade);

  readonly context = input.required<OrderPlanFieldsContext>();

  readonly form = signal<DomainOrderForm>(createDomainOrder());
  readonly plan = computed(() => this.context().plan);

  private readonly choices = toSignal(this.facade.value$('orderChoices'), { initialValue: null });
  readonly tlds = computed(() => this.choices()?.tlds ?? []);
  readonly accounts = computed(() => this.choices()?.accounts ?? []);
  readonly dnsAccounts = computed(() => this.choices()?.dnsAccounts ?? []);
  /** Takes the contacts that are added meanwhile. */
  readonly contacts = linkedSignal<DomainContact[]>(() => this.choices()?.contacts ?? []);
  readonly loading = toSignal(this.facade.loading$('orderChoices'), { initialValue: false });

  /** Search text; the chosen domain is `form().name`. */
  readonly query = signal('');
  private readonly checks = toSignal(this.facade.value$('checks'), { initialValue: null });
  readonly results = computed(() => this.checks() ?? []);
  private readonly accountDomains = toSignal(this.facade.value$('connectable'), { initialValue: null });
  readonly connectable = computed(() => this.accountDomains() ?? []);
  private readonly checksLoading = toSignal(this.facade.loading$('checks'), { initialValue: false });
  private readonly connectableLoading = toSignal(this.facade.loading$('connectable'), { initialValue: false });
  readonly checking = computed(() => this.checksLoading() || this.connectableLoading());
  readonly otherContacts = signal(false);

  private readonly choicesError = toSignal(this.facade.error$('orderChoices'), { initialValue: null });
  private readonly checksError = toSignal(this.facade.error$('checks'), { initialValue: null });
  private readonly connectableError = toSignal(this.facade.error$('connectable'), { initialValue: null });
  readonly error = computed(() => this.choicesError() ?? this.checksError() ?? this.connectableError());

  readonly contactOpen = signal(false);
  readonly editingContact = signal<DomainContact | null>(null);
  /** Field a new contact is put into. */
  private contactRole: DomainContactRole = 'owner';
  private readonly contactDialog = viewChild.required<TemplateRef<unknown>>('contactDialog');
  private contactDialogView: EmbeddedViewRef<unknown> | null = null;

  readonly accountMode = computed(() => this.plan().customerCloudAccountMode ?? 'prohibited');
  readonly dnsAccountMode = computed(() => this.plan().customerDnsAccountMode ?? 'prohibited');
  /** The plan needs an own registrar account and there is none. */
  readonly accountMissing = computed(
    () => !this.loading() && this.accountMode() === 'required' && this.accounts().length === 0,
  );
  readonly actions = computed(() => listDomainOrderActions(this.tlds(), !!this.form().accountId));

  private readonly chosen = computed(() => this.results().find(({ name }) => name === this.form().name) ?? null);
  /** Registrar the order goes to: its capabilities and required contact details count. */
  private readonly registrar = computed(() => {
    const tld = findDomainTld(this.form().name, this.tlds());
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
    listMissingContactFields(
      this.contacts().find(({ id }) => id === this.form().owner),
      this.contactFields(),
    ),
  );
  private readonly storedName = computed(() => domainOrderFromConfig(this.context().config ?? {}).name);
  private readonly nameChosen = computed(() => {
    const { action, name } = this.form();
    const chosen = this.chosen();

    if (!name) return false;

    // A stored line keeps its domain without another check; the server checks again anyway.
    return (
      action === 'connect' || (chosen ? isDomainOrderable(action, chosen.availability) : name === this.storedName())
    );
  });
  private readonly dnsAccountMissing = computed(
    () =>
      this.dnsAccountMode() === 'required' && this.dnsAccounts().length === 0 && this.form().nameserverMode === 'zone',
  );
  private readonly valid = computed(() => {
    const form = this.form();

    return (
      !this.loading() &&
      this.nameChosen() &&
      (this.accountMode() !== 'required' || !!form.accountId) &&
      (form.action === 'connect' || (!!form.owner && this.missingFields().length === 0)) &&
      (form.action !== 'transfer' || !!form.authCode.trim()) &&
      areOrderNameserversValid(form) &&
      !this.dnsAccountMissing()
    );
  });

  private readonly state = computed<OrderPlanFieldsState>(() => {
    const form = this.form();

    return {
      valid: this.valid(),
      requestedConfig: domainOrderConfig(form, this.privacyOffered()),
      pricingConfig: this.nameChosen()
        ? {
            [DOMAIN_CONFIG.domain]: form.name,
            [DOMAIN_CONFIG.action]: form.action,
            ...(form.accountId ? { [ORDER_PROVIDER_ACCOUNT_KEY]: form.accountId } : {}),
          }
        : null,
      summary: listDomainOrderSummary(form, this.accounts(), this.contacts()),
    };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.contactDialogView?.destroy();
      this.facade.closeView('order');
    });
    effect(() => {
      const context = this.context();

      untracked(() => this.start(context));
    });
    effect(() => {
      const state = this.state();

      untracked(() => this.context().changed(state));
    });
    this.facade
      .loaded$('orderChoices')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.applyChoices();
        this.loadConnectable();
      });
    this.facade
      .loaded$('checks')
      .pipe(takeUntilDestroyed())
      .subscribe((results) => this.chooseFirst(results));
  }

  set(change: Partial<DomainOrderForm>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  chooseAccount(accountId: string): void {
    const action = this.form().action === 'connect' && !accountId ? 'register' : this.form().action;

    this.set({ accountId, action, name: '' });
    this.restartSearch();
  }

  chooseAction(action: DomainAction): void {
    this.set({ action, name: '' });
    this.restartSearch();
  }

  check(): void {
    const names = listDomainCheckNames(this.query(), this.tlds());

    if (names.length === 0 || this.checking()) return;

    this.facade.load({
      kind: 'checks',
      planId: this.plan().id,
      names,
      accountId: this.form().accountId || null,
    });
  }

  /** The dialog opens next to the wizard, which steps aside meanwhile (dialogs do not stack). */
  openContact({ role, contact }: DomainContactRequest): void {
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

  onContactSaved(contact: DomainContact): void {
    this.contacts.update((contacts) =>
      contacts.some(({ id }) => id === contact.id)
        ? contacts.map((entry) => (entry.id === contact.id ? contact : entry))
        : [...contacts, contact],
    );
    this.set({ [this.contactRole]: contact.id });
  }

  private start({ plan, config }: OrderPlanFieldsContext): void {
    const form = config ? domainOrderFromConfig(config) : createDomainOrder();

    this.form.set(form);
    this.query.set(form.name);
    this.otherContacts.set(!!(form.admin || form.tech || form.billing));
    this.facade.closeView('orderSearch');
    this.facade.load({ kind: 'orderChoices', plan });
  }

  /** What was found belongs to another account or another kind of order. */
  private restartSearch(): void {
    this.facade.closeView('orderSearch');
    this.loadConnectable();
  }

  private chooseFirst(results: DomainCheck[]): void {
    const { action } = this.form();

    this.set({ name: results.find(({ availability }) => isDomainOrderable(action, availability))?.name ?? '' });
  }

  /** Keeps stored choices that still exist; required accounts and the owner are preselected. */
  private applyChoices(): void {
    const form = this.form();
    const pick = (stored: string, entries: ReadonlyArray<{ id: string }>, required: boolean): string => {
      if (entries.some(({ id }) => id === stored)) return stored;

      return required ? (entries[0]?.id ?? '') : '';
    };

    this.set({
      owner: pick(form.owner, this.contacts(), true),
      accountId: pick(form.accountId, this.accounts(), this.accountMode() === 'required'),
      dnsAccountId: pick(form.dnsAccountId, this.dnsAccounts(), this.dnsAccountMode() === 'required'),
    });

    if (!this.actions().includes(this.form().action) && this.actions().length > 0) {
      this.set({ action: this.actions()[0] });
    }
  }

  private loadConnectable(): void {
    const { accountId, action } = this.form();

    if (action === 'connect' && accountId) this.facade.load({ kind: 'connectable', accountId });
  }
}
