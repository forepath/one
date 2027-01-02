import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormSwitchComponent,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { DOMAIN_POLL_MS } from '../../constants/domain-manager.constants';
import {
  DOMAIN_RENEW_LABEL,
  domainConfirmationTexts,
  domainUpdateNotice,
} from '../../labels/domain-confirmations.labels';
import {
  DOMAIN_CHANGE_CONTACTS_LABEL,
  DOMAIN_CHANGE_NAMESERVERS_LABEL,
  DOMAIN_HISTORY_LABEL,
} from '../../labels/domain-manager.labels';
import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import type {
  DomainConfirmation,
  DomainDialog,
  DomainDsRecord,
  DomainSwitch,
  RegisteredDomain,
} from '../../types/domain-manager.types';
import type { DomainTarget, DomainUpdate } from '../../types/domain-requests.types';
import {
  domainServiceLink,
  domainZoneLink,
  isDomainInProgress,
  listDomainContacts,
  listDomainDetails,
  listDomainDnsDetails,
  usesDomainZone,
} from '../../utils/domain-details.utils';
import { DomainAlertsComponent } from '../domain-alerts/domain-alerts.component';
import { DomainAuthCodeModalComponent } from '../domain-auth-code-modal/domain-auth-code-modal.component';
import { DomainDnssecModalComponent } from '../domain-dnssec-modal/domain-dnssec-modal.component';
import { DomainHistoryComponent } from '../domain-history/domain-history.component';
import { DomainNameserversModalComponent } from '../domain-nameservers-modal/domain-nameservers-modal.component';
import { DomainRetryModalComponent } from '../domain-retry-modal/domain-retry-modal.component';
import { DomainRolesModalComponent } from '../domain-roles-modal/domain-roles-modal.component';

/**
 * One domain with everything that can be changed for it: nameservers, protection, contacts and the history of its
 * orders. Shown on the domain's page and in the "Domain" tab of its service.
 */
@Component({
  selector: 'decabill-domain-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DomainAlertsComponent,
    DomainAuthCodeModalComponent,
    DomainDnssecModalComponent,
    DomainHistoryComponent,
    DomainNameserversModalComponent,
    DomainRetryModalComponent,
    DomainRolesModalComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormSwitchComponent,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './domain-detail.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0 overflow-auto' },
})
export class DomainDetailComponent {
  private readonly facade = inject(DomainManagerFacade);
  private readonly notify = inject(NOTIFY);

  /** One of both: the domain itself, or the subscription it belongs to. */
  readonly domainId = input<string | null>(null);
  readonly subscriptionId = input<string | null>(null);
  readonly adminMode = input(false);
  readonly loaded = output<RegisteredDomain>();

  readonly detailsTitle = $localize`:@@domain-manager-detailsTitle:Details`;
  readonly dnsTitle = $localize`:@@domain-manager-dnsTitle:DNS`;
  readonly protectionTitle = $localize`:@@domain-manager-protectionTitle:Protection`;
  readonly contactsTitle = $localize`:@@domain-manager-tabContacts:Contacts`;
  readonly historyTitle = DOMAIN_HISTORY_LABEL;
  readonly refreshLabel = $localize`:@@domain-manager-refresh:Read from the registrar again`;
  readonly actionsLabel = $localize`:@@domain-manager-actions:Actions of the domain`;
  readonly renewLabel = DOMAIN_RENEW_LABEL;
  readonly nameserversLabel = DOMAIN_CHANGE_NAMESERVERS_LABEL;
  readonly editContactsLabel = DOMAIN_CHANGE_CONTACTS_LABEL;
  readonly authCodeLabel = $localize`:@@domain-manager-authCodeTitle:Transfer code`;

  readonly domain = toSignal(this.facade.value$('domain'), { initialValue: null });
  readonly loading = toSignal(this.facade.loading$('domain'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('domain'), { initialValue: null });
  readonly busy = toSignal(this.facade.busy$('domain'), { initialValue: false });
  private readonly loadedOperations = toSignal(this.facade.value$('operations'), { initialValue: null });
  private readonly loadedContacts = toSignal(this.facade.value$('contacts'), { initialValue: null });
  readonly operations = computed(() => this.loadedOperations() ?? []);
  /** Administrators read those of all customers. */
  private readonly contacts = computed(() => this.loadedContacts() ?? []);
  /** Contacts of the domain's customer. */
  readonly ownContacts = computed(() => this.contacts().filter(({ userId }) => userId === this.domain()?.userId));

  readonly detailItems = computed(() => this.describe((domain) => listDomainDetails(domain, this.adminMode())) ?? []);
  readonly dnsItems = computed(() => this.describe(listDomainDnsDetails) ?? []);
  readonly contactItems = computed(() => this.describe((domain) => listDomainContacts(domain, this.contacts())) ?? []);
  readonly zoneLink = computed(() => this.describe((domain) => domainZoneLink(domain, this.adminMode())));
  readonly serviceLink = computed(() => this.describe((domain) => domainServiceLink(domain, this.adminMode())));

  /** Dialogs do not stack: at most one is open. */
  readonly dialog = signal<DomainDialog | null>(null);
  readonly dialogError = signal<string | null>(null);
  readonly confirmation = signal<DomainConfirmation>('renew');
  readonly confirmTexts = computed(() =>
    domainConfirmationTexts(this.confirmation(), this.domain()?.displayName ?? ''),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.closeView('domain'));
    effect(() => {
      const target = this.findTarget();
      const adminMode = this.adminMode();

      if (target) untracked(() => this.facade.load({ kind: 'domain', target, adminMode }, { reset: true }));
    });
    this.facade
      .loaded$('domain')
      .pipe(takeUntilDestroyed())
      .subscribe((domain) => this.onDomain(domain));
    this.facade
      .updated$()
      .pipe(takeUntilDestroyed())
      .subscribe(({ update, domain }) => this.onUpdated(update, domain));
    this.facade
      .changed$('resendVerification')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.notify.success($localize`:@@domain-manager-verificationSent:The email was sent again.`));
    this.facade
      .refused$('domain')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.onRefused(message));

    const timer = setInterval(() => this.poll(), DOMAIN_POLL_MS);

    destroyRef.onDestroy(() => clearInterval(timer));
  }

  refresh(): void {
    this.update({ kind: 'refresh' });
  }

  setSwitch(setting: DomainSwitch, enabled: boolean): void {
    this.update({ kind: 'setSwitch', setting, enabled });
  }

  /** One switch for zones managed here; other nameservers need the keys of the zone there. */
  setDnssec(enabled: boolean): void {
    const domain = this.domain();

    if (!domain) return;

    if (!enabled) this.ask('dnssecOff');
    else if (usesDomainZone(domain) && domain.zone.state === 'ready') this.switchDnssecOn();
    else this.openDialog('dnssec');
  }

  switchDnssecOn(record: DomainDsRecord | null = null): void {
    this.update({ kind: 'setDnssec', input: { enabled: true, ...(record ? { dsRecords: [record] } : {}) } });
  }

  setNameservers(nameservers: string[]): void {
    this.update({ kind: 'setNameservers', input: { mode: 'external', nameservers } });
  }

  ask(confirmation: DomainConfirmation): void {
    this.confirmation.set(confirmation);
    this.openDialog('confirm');
  }

  confirm(): void {
    switch (this.confirmation()) {
      case 'zone':
        return this.update({ kind: 'setNameservers', input: { mode: 'zone' } });
      case 'dnssecOff':
        return this.update({ kind: 'setDnssec', input: { enabled: false } });
      default:
        return this.update({ kind: 'renew' });
    }
  }

  openDialog(dialog: DomainDialog): void {
    this.dialogError.set(null);
    this.dialog.set(dialog);
  }

  /** Called by the dialogs, of which only the open one can close itself. */
  setDialog(dialog: DomainDialog, isOpen: boolean): void {
    if (isOpen) this.dialog.set(dialog);
    else if (this.dialog() === dialog) this.dialog.set(null);
  }

  update(update: DomainUpdate): void {
    const domain = this.domain();

    if (!domain || this.busy()) return;

    this.dialogError.set(null);
    this.facade.change({ ...update, domainId: domain.id, adminMode: this.adminMode() });
  }

  resendVerification(): void {
    const domain = this.domain();

    if (domain && !this.busy()) {
      this.facade.change({ kind: 'resendVerification', domainId: domain.id, adminMode: this.adminMode() });
    }
  }

  private describe<T>(read: (domain: RegisteredDomain) => T): T | null {
    const domain = this.domain();

    return domain && read(domain);
  }

  private findTarget(): DomainTarget | null {
    const domainId = this.domainId();
    const subscriptionId = this.subscriptionId();

    if (domainId) return { kind: 'domain', id: domainId };

    return subscriptionId ? { kind: 'subscription', id: subscriptionId } : null;
  }

  /** The page follows a domain that waits for the registrar. */
  private poll(): void {
    const domain = this.domain();
    const target = this.findTarget();

    if (!target || !domain || !isDomainInProgress(domain) || this.busy() || this.loading()) return;

    this.facade.load({ kind: 'domain', target, adminMode: this.adminMode() }, { silent: true });
  }

  private onDomain(domain: RegisteredDomain): void {
    const adminMode = this.adminMode();

    this.loaded.emit(domain);
    this.facade.load({ kind: 'operations', domainId: domain.id, adminMode }, { silent: true });

    if (this.contacts().length === 0) this.facade.load({ kind: 'contacts', adminMode }, { silent: true });
  }

  private onUpdated(update: DomainUpdate, domain: RegisteredDomain): void {
    this.dialog.set(null);
    this.notify.success(domainUpdateNotice(update));
    this.onDomain(domain);
  }

  private onRefused(message: string): void {
    const dialog = this.dialog();

    if (dialog && dialog !== 'confirm' && dialog !== 'authCode') {
      this.dialogError.set(message);
    } else {
      if (dialog === 'confirm') this.dialog.set(null);

      this.notify.error(message);
    }
  }
}
