import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CustomerDnsAccountsService,
  type CustomerDnsAccount,
  type CustomerDnsAccountZone,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { dnsErrorMessage } from '../dns-manager.errors';

/** What to do with the form: assign a domain the customer has, or add one (at the operator's DNS or in an account). */
export type DnsOwnDomainValue =
  | { kind: 'existing'; domainId: string }
  | { kind: 'new'; name: string; dnsAccountId: string | null };

const EXISTING = 'existing';
const OPERATOR = 'operator';
const NEW_ZONE = '';

/**
 * "Own domain" fields of the DNS tab and the Domains page: a domain the customer already has (DNS tab only), a new one
 * at the operator's DNS, or one in an own DNS account (a zone that exists there, or a new one). Emits null while
 * incomplete.
 */
@Component({
  selector: 'framework-dns-own-domain-form',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, FpcAlertComponent, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './dns-own-domain-form.component.html',
})
export class DnsOwnDomainFormComponent implements OnInit {
  private readonly accountsService = inject(CustomerDnsAccountsService);
  private readonly destroyRef = inject(DestroyRef);

  /** Adds to this account only: no choice of the source. */
  readonly account = input<{ id: string } | null>(null);
  readonly existing = input<ReadonlyArray<{ id: string; name: string }>>([]);
  readonly operatorAllowed = input(false);
  readonly accountsAllowed = input(false);
  readonly valueChange = output<DnsOwnDomainValue | null>();

  readonly accounts = signal<CustomerDnsAccount[]>([]);
  readonly accountsLoaded = signal(false);
  readonly zones = signal<CustomerDnsAccountZone[]>([]);
  readonly zonesLoading = signal(false);
  readonly error = signal<string | null>(null);
  private zonesRequest?: Subscription;

  /** `existing`, `operator` or an account id; empty until something can be chosen. */
  readonly source = signal('');
  readonly domainId = signal('');
  readonly zoneName = signal(NEW_ZONE);
  readonly name = signal('');

  readonly EXISTING = EXISTING;
  readonly OPERATOR = OPERATOR;
  readonly inAccount = computed(() => !!this.source() && this.source() !== EXISTING && this.source() !== OPERATOR);
  /** One possibility only: no choice to show. */
  readonly choiceCount = computed(
    () => (this.existing().length > 0 ? 1 : 0) + (this.operatorAllowed() ? 1 : 0) + this.accounts().length,
  );

  readonly value = computed<DnsOwnDomainValue | null>(() => {
    if (this.source() === EXISTING) {
      return this.domainId() ? { kind: 'existing', domainId: this.domainId() } : null;
    }

    const name = (this.inAccount() && this.zoneName() ? this.zoneName() : this.name()).trim();

    if (!this.source() || !name) return null;

    return { kind: 'new', name, dnsAccountId: this.inAccount() ? this.source() : null };
  });

  constructor() {
    effect(() => this.valueChange.emit(this.value()));
  }

  ngOnInit(): void {
    const account = this.account();

    if (account) {
      this.setSource(account.id);

      return;
    }

    this.domainId.set(this.existing()[0]?.id ?? '');
    this.setSource(this.existing().length > 0 ? EXISTING : this.operatorAllowed() ? OPERATOR : '');

    if (!this.accountsAllowed()) return;

    this.accountsService
      .list({ limit: 100 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items }) => {
          this.accounts.set(items.filter((account) => account.isActive && account.status === 'valid'));
          this.accountsLoaded.set(true);

          if (!this.source() && this.accounts().length > 0) this.setSource(this.accounts()[0].id);
        },
        error: (error: unknown) => this.error.set(dnsErrorMessage(error)),
      });
  }

  setSource(source: string): void {
    this.source.set(source);
    this.error.set(null);
    this.zonesRequest?.unsubscribe();
    this.zones.set([]);
    this.zoneName.set(NEW_ZONE);

    if (this.inAccount()) this.loadZones(source);
  }

  private loadZones(accountId: string): void {
    this.zonesLoading.set(true);
    this.zonesRequest = this.accountsService
      .zones(accountId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (zones) => {
          this.zones.set(zones.filter((zone) => !zone.connected));
          this.zoneName.set(this.zones()[0]?.name ?? NEW_ZONE);
          this.zonesLoading.set(false);
        },
        error: (error: unknown) => {
          this.zonesLoading.set(false);
          this.error.set(dnsErrorMessage(error));
        },
      });
  }
}
