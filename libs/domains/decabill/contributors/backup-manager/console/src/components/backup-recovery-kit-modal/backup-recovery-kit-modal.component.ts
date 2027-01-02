import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  HAS_ACCOUNT_PASSWORD,
  SECOND_FACTOR,
  type SecondFactorChallenge,
  type SecondFactorMethod,
  SecondFactorPromptDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { saveTextFile } from '@forepath/shared/frontend/util-download';

import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { BackupRecoveryKit } from '../../types/backup-manager.types';
import type { BackupConfirmation, BackupChangeFailure } from '../../types/backup-requests.types';
import { recoveryKitText } from '../../utils/backup-recovery-kit.utils';

/** The server has not got a second factor yet. */
const SECOND_FACTOR_REQUIRED = 'STEP_UP_2FA_REQUIRED';

/** Downloads the recovery kit of a service after confirming the account. */
@Component({
  selector: 'decabill-backup-recovery-kit-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    SecondFactorPromptDirective,
  ],
  templateUrl: './backup-recovery-kit-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupRecoveryKitModalComponent {
  private readonly facade = inject(BackupManagerFacade);
  private readonly secondFactor = inject(SECOND_FACTOR);

  readonly open = model(false);
  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  /** Accounts of OIDC / SAML sign-ins have no password to confirm. */
  readonly needsPassword = inject(HAS_ACCOUNT_PASSWORD);

  readonly t = {
    title: $localize`:@@backup-manager-recoveryKit:Recovery kit`,
    intro: $localize`:@@backup-manager-recoveryKitIntro:The file contains the folders and encryption passwords of this service's backups. Together with the login data of the target it opens them without this console. Keep it in a safe place.`,
    confirm: $localize`:@@backup-manager-confirmAccount:Confirm it is you`,
    password: $localize`:@@backup-manager-currentPassword:Current password`,
    download: $localize`:@@backup-manager-download:Download`,
    none: $localize`:@@backup-manager-kitEmpty:There are no backups yet. Download the kit after the first one.`,
  };

  readonly busy = toSignal(this.facade.busy$('createRecoveryKit'), { initialValue: false });
  readonly error = signal<string | null>(null);
  readonly password = signal('');
  readonly challenge = signal<SecondFactorChallenge | null>(null);
  readonly method = signal<SecondFactorMethod | null>(null);
  readonly code = signal('');
  readonly canSubmit = computed(() => {
    const method = this.method();

    return (
      !this.busy() &&
      (!this.needsPassword || !!this.password()) &&
      (!this.challenge() ||
        (!!method && method !== 'webauthn' && this.secondFactor.isCodeComplete(method, this.code())))
    );
  });

  constructor() {
    effect(() => {
      this.open();
      untracked(() => this.reset());
    });
    this.facade
      .changed$('createRecoveryKit')
      .pipe(takeUntilDestroyed())
      .subscribe((kit) => this.saveKit(kit));
    this.facade
      .refused$('createRecoveryKit')
      .pipe(takeUntilDestroyed())
      .subscribe((failure) => this.onRefused(failure));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('recoveryKit'));
  }

  submit(webauthn?: object): void {
    if (!webauthn && !this.canSubmit()) return;

    const method = this.method();
    const proof: BackupConfirmation = webauthn
      ? { method: 'webauthn', webauthn }
      : this.challenge() && method
        ? { method, code: this.secondFactor.normalizeCode(method, this.code()) }
        : {};

    this.error.set(null);
    this.code.set('');
    this.facade.change({
      kind: 'createRecoveryKit',
      subscriptionId: this.subscriptionId(),
      itemId: this.itemId(),
      confirmation: { ...(this.needsPassword ? { currentPassword: this.password() } : {}), ...proof },
    });
  }

  private saveKit(kit: BackupRecoveryKit): void {
    if (kit.sets.length === 0) {
      this.error.set(this.t.none);

      return;
    }

    saveTextFile(recoveryKitText(kit), `backup-recovery-kit-${kit.serviceName.replace(/[^A-Za-z0-9._-]+/g, '-')}.txt`);
    this.open.set(false);
  }

  private onRefused({ message, challenge }: BackupChangeFailure): void {
    if (challenge) this.challenge.set(challenge);

    // The first answer only asks for the second factor.
    if (challenge?.code !== SECOND_FACTOR_REQUIRED) this.error.set(message);
  }

  private reset(): void {
    this.error.set(null);
    this.password.set('');
    this.challenge.set(null);
    this.method.set(null);
    this.code.set('');
  }
}
