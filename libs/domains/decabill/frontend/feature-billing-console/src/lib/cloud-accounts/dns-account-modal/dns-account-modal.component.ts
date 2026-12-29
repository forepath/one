import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  CustomerDnsAccountsService,
  type CustomerDnsAccount,
  type CustomerDnsAccountOptions,
  type CustomerDnsProviderOption,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import {
  dnsAccountFormValid,
  dnsAccountsErrorMessage,
  emptyDnsAccountForm,
  toCreateDnsAccountDto,
  toUpdateDnsAccountDto,
  type DnsAccountForm,
} from '../dns-accounts.util';

/**
 * Create / edit dialog of an own DNS account: name, provider (create only) and the provider's credential fields
 * (write-only: on edit they stay empty, typed values replace all of them).
 */
@Component({
  selector: 'framework-dns-account-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './dns-account-modal.component.html',
})
export class DnsAccountModalComponent {
  private readonly service = inject(CustomerDnsAccountsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Account to edit; null creates a new one. */
  readonly account = input<CustomerDnsAccount | null>(null);
  readonly options = input<CustomerDnsAccountOptions | null>(null);
  readonly saved = output<CustomerDnsAccount>();

  readonly createTitle = $localize`:@@featureDnsAccounts-createTitle:Add DNS account`;
  readonly editTitle = $localize`:@@featureDnsAccounts-editTitle:Edit DNS account`;
  readonly keepPlaceholder = $localize`:@@featureCloudAccounts-credentialKeep:Configured. Leave blank to keep.`;

  form: DnsAccountForm = emptyDnsAccountForm();
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly creating = computed(() => !this.account());
  readonly providers = computed(() => this.options()?.providers ?? []);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const account = this.account();
      const providers = this.providers();

      untracked(() => {
        this.form = {
          ...emptyDnsAccountForm(account?.providerType ?? providers[0]?.type ?? ''),
          name: account?.name ?? '',
        };
        this.error.set(null);
      });
    });
  }

  provider(): CustomerDnsProviderOption | undefined {
    return this.providers().find((provider) => provider.type === this.form.providerType);
  }

  onProviderChange(providerType: string): void {
    // Credentials belong to one provider.
    this.form = { ...emptyDnsAccountForm(providerType), name: this.form.name };
  }

  credentialPlaceholder(envKey: string): string | null {
    return this.account()?.credentialsConfigured?.[envKey] ? this.keepPlaceholder : null;
  }

  valid(): boolean {
    return dnsAccountFormValid(this.form, this.fieldKeys(), this.creating());
  }

  submit(): void {
    if (!this.valid() || this.saving()) return;

    const account = this.account();
    const keys = this.fieldKeys();
    const request$ = account
      ? this.service.update(account.id, toUpdateDnsAccountDto(this.form, account, keys))
      : this.service.create(toCreateDnsAccountDto(this.form, keys));

    this.saving.set(true);
    this.error.set(null);
    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.open.set(false);

        if (account) {
          this.notify.success($localize`:@@featureDnsAccounts-saved:DNS account saved.`);
        } else if (result.status === 'valid') {
          this.notify.success($localize`:@@featureDnsAccounts-created:DNS account added and verified.`);
        } else {
          this.notify.warning(
            $localize`:@@featureDnsAccounts-createdUnverified:DNS account added, but the provider could not be reached. Verify it again later.`,
          );
        }

        this.saved.emit(result);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(dnsAccountsErrorMessage(error));
      },
    });
  }

  private fieldKeys(): string[] {
    return (this.provider()?.credentialFields ?? []).map((field) => field.envKey);
  }
}
