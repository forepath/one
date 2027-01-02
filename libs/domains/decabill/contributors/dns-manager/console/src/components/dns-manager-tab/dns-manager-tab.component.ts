import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcKeyValueListComponent,
  FpcLaneHeaderComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { filter } from 'rxjs';

import { DNS_ACCESS_LABELS, DNS_GRANT_KIND_LABELS } from '../../labels/dns-manager.labels';
import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsGrant, DnsManagerOverview } from '../../types/dns-manager.types';
import type { DnsAddedDomain } from '../../types/dns-own-domains.types';
import type { DnsRecordTarget } from '../../types/dns-records.types';
import type { DnsChange, DnsServiceRef } from '../../types/dns-requests.types';
import { dnsAddKinds } from '../../utils/dns-add-kinds.utils';
import { dnsGrantDetailItems, dnsNameserversMessage } from '../../utils/dns-domains.utils';
import { DnsAddDomainDialogComponent } from '../dns-add-domain-dialog/dns-add-domain-dialog.component';
import { DnsRecordsTableComponent } from '../dns-records-table/dns-records-table.component';

/**
 * DNS service tab: the service's zones (own domains and subdomains of shared zones) and their records. Customers change
 * records only in writable grants; admin mode is always writable and manages grants. Own domains belong to the customer
 * (Domains page): here they are assigned to the service or taken off it.
 */
@Component({
  selector: 'decabill-dns-manager-tab',
  imports: [
    FormsModule,
    DnsAddDomainDialogComponent,
    DnsRecordsTableComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcKeyValueListComponent,
    FpcLaneHeaderComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './dns-manager-tab.component.html',
  styleUrl: './dns-manager-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DnsManagerTabComponent {
  private readonly facade = inject(DnsManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  readonly addDomainLabel = $localize`:@@dns-manager-addDomain:Add domain`;
  readonly copyDomainLabel = $localize`:@@dns-manager-copyDomain:Copy domain`;
  readonly copiedLabel = $localize`:@@dns-manager-copied:Copied`;
  /** Briefly true after the selected domain was copied (check mark instead of the clipboard icon). */
  readonly rootCopied = signal(false);
  private rootCopiedTimer: ReturnType<typeof setTimeout> | null = null;
  readonly domainActionsLabel = $localize`:@@dns-manager-domainActionsAria:Domain actions`;
  readonly removeGrantTitle = $localize`:@@dns-manager-removeGrant:Remove zone`;
  readonly zoneSelectLabel = $localize`:@@dns-manager-zoneSelect:Zone`;
  readonly accessLabels = DNS_ACCESS_LABELS;
  readonly kindLabels = DNS_GRANT_KIND_LABELS;

  readonly overview = toSignal(this.facade.value$('overview'), { initialValue: null });
  readonly loading = toSignal(this.facade.loading$('overview'), { initialValue: false });
  readonly error = toSignal(this.facade.error$('overview'), { initialValue: null });
  readonly mutating = toSignal(this.facade.busy$('domains'), { initialValue: false });
  /** Failure of the last change, shown inline in the open dialog (actions without a dialog toast it). */
  readonly mutationError = signal<string | null>(null);
  readonly selectedGrantId = signal<string | null>(null);
  /** An own domain that was just assigned: its grant is only known once the overview is loaded again. */
  private addedDomainId: string | null = null;

  readonly grants = computed(() => this.overview()?.grants ?? []);
  readonly selectedGrant = computed(
    () => this.grants().find((grant) => grant.id === this.selectedGrantId()) ?? this.grants()[0] ?? null,
  );
  readonly detailItems = computed(() => {
    const grant = this.selectedGrant();

    return grant ? dnsGrantDetailItems(grant, this.overview()?.limits.recordQuota ?? 0, this.adminMode()) : [];
  });
  readonly writable = computed(() => this.selectedGrant()?.writable === true);
  /** Records of the selected grant (a new target reloads the table, also after every load of the overview). */
  readonly recordTarget = computed<DnsRecordTarget>(() => {
    const grantId = this.selectedGrant()?.id ?? '';

    // Another service only counts once its overview is here: until then the grant belongs to the old one.
    return untracked(() => ({ kind: 'grant', ...this.service(), grantId, adminMode: this.adminMode() }));
  });
  /** Kinds of domain the "+" button offers. */
  readonly addKinds = computed(() => dnsAddKinds(this.overview(), this.adminMode()));
  readonly addDomainOpen = signal(false);
  readonly removeGrantOpen = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.closeView('service'));
    effect(() => {
      this.service();
      this.adminMode();
      untracked(() => {
        this.selectedGrantId.set(null);
        this.load();
      });
    });
    this.facade
      .loaded$('overview')
      .pipe(takeUntilDestroyed())
      .subscribe((overview) => this.selectGrantOf(overview));
    this.facade
      .changed$('removeGrant')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.removeGrantOpen.set(false);
        this.selectedGrantId.set(null);
        this.notify.success($localize`:@@dns-manager-grantRemoved:Zone removed from this service.`);
        this.load();
      });
    this.facade
      .changed$('updateGrantAccess')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.facade
      .refused$('domains')
      .pipe(
        takeUntilDestroyed(),
        filter(({ kind }) => kind === 'removeGrant' || kind === 'updateGrantAccess'),
      )
      .subscribe(({ message }) => {
        if (this.removeGrantOpen()) this.mutationError.set(message);
        else this.notify.error(message);
      });
  }

  load(): void {
    this.facade.load({ kind: 'overview', service: this.service(), adminMode: this.adminMode() });
  }

  selectGrant(grantId: string): void {
    this.selectedGrantId.set(grantId);
  }

  nameserversMessage(grant: DnsGrant): string {
    return dnsNameserversMessage(grant.zone.nameservers);
  }

  /** Copies the selected domain (zone or subdomain) to the clipboard. */
  async copySelectedRoot(): Promise<void> {
    const root = this.selectedGrant()?.root;

    if (!root || !navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(root);
      this.rootCopied.set(true);

      if (this.rootCopiedTimer) clearTimeout(this.rootCopiedTimer);

      this.rootCopiedTimer = setTimeout(() => this.rootCopied.set(false), 2000);
    } catch {
      this.rootCopied.set(false);
    }
  }

  /** Shows a domain that the dialog has added. */
  showAdded(added: DnsAddedDomain): void {
    if ('grantId' in added) this.selectedGrantId.set(added.grantId);
    else this.addedDomainId = added.domainId;

    this.load();
  }

  canRemoveGrant(grant: DnsGrant | null): boolean {
    return !!grant && (this.adminMode() || grant.origin !== 'admin');
  }

  openRemoveGrant(): void {
    this.mutationError.set(null);
    this.removeGrantOpen.set(true);
  }

  confirmRemoveGrant(): void {
    const grantId = this.selectedGrant()?.id;

    if (!grantId) return;

    this.change({ kind: 'removeGrant', service: this.service(), grantId, adminMode: this.adminMode() });
  }

  toggleAccess(): void {
    const grant = this.selectedGrant();

    if (!grant || !this.adminMode()) return;

    this.change({
      kind: 'updateGrantAccess',
      service: this.service(),
      grantId: grant.id,
      access: grant.access === 'write' ? 'read' : 'write',
    });
  }

  private selectGrantOf({ grants }: DnsManagerOverview): void {
    const wanted = grants.find((grant) => grant.scope === 'zone' && grant.zone.id === this.addedDomainId);

    this.addedDomainId = null;

    if (wanted) this.selectedGrantId.set(wanted.id);

    if (!grants.some((grant) => grant.id === this.selectedGrantId())) this.selectedGrantId.set(grants[0]?.id ?? null);
  }

  private change(change: DnsChange): void {
    if (this.mutating()) return;

    this.mutationError.set(null);
    this.facade.change(change);
  }

  private service(): DnsServiceRef {
    return { subscriptionId: this.subscriptionId(), itemId: this.itemId() };
  }
}
