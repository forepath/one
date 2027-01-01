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
  CustomerCloudAccountsService,
  type CustomerCloudAccount,
  type CustomerCloudAccountOptions,
  type CustomerCloudProviderOption,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCheckPickerComponent,
  FpcCheckPickerMemo,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import {
  cloudAccountFormOf,
  cloudAccountFormValid,
  cloudAccountsErrorMessage,
  cloudProviderOf,
  cloudServiceTypeItems,
  emptyCloudAccountForm,
  toCreateCloudAccountDto,
  toUpdateCloudAccountDto,
  type CloudAccountForm,
} from '../cloud-accounts.util';

/**
 * Create / edit dialog of a cloud account: name, provider (create only), the provider's credential fields (write-only:
 * on edit they stay empty, typed values replace all of them) and the service types the account overrides.
 */
@Component({
  selector: 'framework-cloud-account-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCheckPickerComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './cloud-account-modal.component.html',
})
export class CloudAccountModalComponent {
  private readonly service = inject(CustomerCloudAccountsService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly memo = new FpcCheckPickerMemo();

  readonly open = model(false);
  /** Account to edit; null creates a new one. */
  readonly account = input<CustomerCloudAccount | null>(null);
  readonly options = input<CustomerCloudAccountOptions | null>(null);
  readonly saved = output<CustomerCloudAccount>();

  readonly title = computed(() => {
    if (this.isDomain()) {
      return this.creating()
        ? $localize`:@@featureDomainAccounts-createTitle:Add domain account`
        : $localize`:@@featureDomainAccounts-editTitle:Edit domain account`;
    }

    return this.creating()
      ? $localize`:@@featureCloudAccounts-createTitle:Add cloud account`
      : $localize`:@@featureCloudAccounts-editTitle:Edit cloud account`;
  });
  readonly serviceTypesLabel = $localize`:@@featureCloudAccounts-serviceTypes:Service types`;
  readonly serviceTypesEmpty = $localize`:@@featureCloudAccounts-serviceTypesEmpty:No service type of this provider allows cloud accounts yet. You can assign them later.`;
  readonly keepPlaceholder = $localize`:@@featureCloudAccounts-credentialKeep:Configured. Leave blank to keep.`;

  form: CloudAccountForm = emptyCloudAccountForm();
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  /** Bumped on form edits so computed views re-read the (plain) form. */
  private readonly revision = signal(0);

  readonly creating = computed(() => !this.account());
  readonly providers = computed(() => this.options()?.providers ?? []);
  /** Registrar account: the dialog is opened with the options of one kind, an account knows its own. */
  readonly isDomain = computed(
    () => (this.account()?.serviceKind ?? this.providers()[0]?.serviceKind ?? 'server') === 'domain',
  );
  /** Our addresses: some registrars refuse requests until the customer allowed them there. */
  readonly outboundAddresses = computed(() =>
    this.isDomain() ? (this.options()?.outboundAddresses ?? []).join(', ') : '',
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const account = this.account();
      const providers = this.providers();

      untracked(() => {
        this.form = account ? cloudAccountFormOf(account) : emptyCloudAccountForm(providers[0]?.id ?? '');
        this.error.set(null);
        this.touch();
      });
    });
  }

  provider(): CustomerCloudProviderOption | undefined {
    this.revision();

    return cloudProviderOf(this.providers(), this.form.providerId);
  }

  fieldKeys(): string[] {
    return (this.provider()?.credentialFields ?? []).map((field) => field.envKey);
  }

  serviceTypeItems(): FpcCheckPickerItem[] {
    this.revision();

    return this.memo.stable('types', cloudServiceTypeItems(this.options()?.serviceTypes ?? [], this.form.providerId));
  }

  selectedServiceTypes(): string[] {
    this.revision();

    return this.memo.stable('selected', [...this.form.serviceTypeIds]);
  }

  onProviderChange(providerId: string): void {
    // Credentials and service types belong to one provider.
    this.form = { ...emptyCloudAccountForm(providerId), name: this.form.name };
    this.touch();
  }

  setServiceTypes(ids: readonly string[]): void {
    this.form = { ...this.form, serviceTypeIds: [...ids] };
    this.touch();
  }

  touch(): void {
    this.revision.update((value) => value + 1);
  }

  credentialPlaceholder(envKey: string): string | null {
    return !this.creating() && this.account()?.credentialsConfigured?.[envKey] ? this.keepPlaceholder : null;
  }

  valid(): boolean {
    this.revision();

    return cloudAccountFormValid(this.form, this.fieldKeys(), this.creating());
  }

  submit(): void {
    if (!this.valid() || this.saving()) return;

    const account = this.account();
    const keys = this.fieldKeys();
    const request$ = account
      ? this.service.update(account.id, toUpdateCloudAccountDto(this.form, account, keys))
      : this.service.create(toCreateCloudAccountDto(this.form, keys));

    this.saving.set(true);
    this.error.set(null);
    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.open.set(false);
        this.notify.success(
          account
            ? $localize`:@@featureCloudAccounts-saved:Cloud account saved.`
            : $localize`:@@featureCloudAccounts-created:Cloud account added and verified.`,
        );
        this.saved.emit(result);
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(cloudAccountsErrorMessage(error));
      },
    });
  }
}
