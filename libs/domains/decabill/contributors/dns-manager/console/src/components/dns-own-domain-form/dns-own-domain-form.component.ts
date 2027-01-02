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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';
import { merge } from 'rxjs';

import { DnsManagerFacade } from '../../state/dns-manager/dns-manager.facade';
import type { DnsOwnDomainValue } from '../../types/dns-own-domains.types';

const EXISTING = 'existing';
const OPERATOR = 'operator';
const NEW_ZONE = '';

/**
 * "Own domain" fields of the DNS tab and the Domains page: a domain the customer already has (DNS tab only), a new one
 * at the operator's DNS, or one in an own DNS account (a zone that exists there, or a new one). Emits null while
 * incomplete.
 */
@Component({
  selector: 'decabill-dns-own-domain-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, FpcAlertComponent, FpcFormControlComponent, FpcFormFieldComponent],
  templateUrl: './dns-own-domain-form.component.html',
})
export class DnsOwnDomainFormComponent implements OnInit {
  private readonly facade = inject(DnsManagerFacade);

  /** Adds to this account only: no choice of the source. */
  readonly account = input<{ id: string } | null>(null);
  readonly existing = input<ReadonlyArray<{ id: string; name: string }>>([]);
  readonly operatorAllowed = input(false);
  readonly accountsAllowed = input(false);
  readonly valueChange = output<DnsOwnDomainValue | null>();

  private readonly loadedAccounts = toSignal(this.facade.value$('accounts'), { initialValue: null });
  private readonly loadedZones = toSignal(this.facade.value$('accountZones'), { initialValue: null });
  readonly accounts = computed(() =>
    (this.loadedAccounts() ?? []).filter((account) => account.isActive && account.status === 'valid'),
  );
  readonly accountsLoaded = computed(() => this.loadedAccounts() !== null);
  readonly zones = computed(() =>
    this.inAccount() ? (this.loadedZones() ?? []).filter((zone) => !zone.connected) : [],
  );
  readonly zonesLoading = toSignal(this.facade.loading$('accountZones'), { initialValue: false });
  readonly error = signal<string | null>(null);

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
    inject(DestroyRef).onDestroy(() => this.facade.closeView('ownDomainForm'));
    this.facade
      .loaded$('accounts')
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (!this.source() && this.accounts().length > 0) this.setSource(this.accounts()[0].id);
      });
    this.facade
      .loaded$('accountZones')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.zoneName.set(this.zones()[0]?.name ?? NEW_ZONE));
    merge(this.facade.error$('accounts'), this.facade.error$('accountZones'))
      .pipe(takeUntilDestroyed())
      .subscribe((error) => {
        if (error) this.error.set(error);
      });
  }

  ngOnInit(): void {
    const account = this.account();

    if (account) {
      this.setSource(account.id);

      return;
    }

    this.domainId.set(this.existing()[0]?.id ?? '');
    this.setSource(this.existing().length > 0 ? EXISTING : this.operatorAllowed() ? OPERATOR : '');

    if (this.accountsAllowed()) this.facade.load({ kind: 'accounts' }, { reset: true });
  }

  setSource(source: string): void {
    this.source.set(source);
    this.error.set(null);
    this.zoneName.set(NEW_ZONE);

    if (this.inAccount()) this.facade.load({ kind: 'accountZones', accountId: source }, { reset: true });
  }
}
