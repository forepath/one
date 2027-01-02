import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { BackupTargetConnectionComponent } from '../../components/backup-target-connection/backup-target-connection.component';
import { BackupTargetLoginComponent } from '../../components/backup-target-login/backup-target-login.component';
import { targetTypeLabels } from '../../labels/backup-manager.labels';
import { BackupManagerFacade } from '../../state/backup-manager/backup-manager.facade';
import type { BackupTarget, BackupTargetType } from '../../types/backup-manager.types';
import {
  targetForm,
  targetConfig,
  targetCredentials,
  isTargetFormComplete,
  isPlainHttp,
} from '../../utils/backup-target-form.utils';

/** Creates and changes a backup target. Administrators do it for a customer. */
@Component({
  selector: 'decabill-backup-target-modal',
  imports: [
    BackupTargetConnectionComponent,
    BackupTargetLoginComponent,
    CustomerSelectDirective,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './backup-target-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupTargetModalComponent {
  private readonly facade = inject(BackupManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly open = model(false);
  /** `null` creates a new one. */
  readonly target = input<BackupTarget | null>(null);
  /** Administrators: customer that a new target starts with. */
  readonly customerId = input('');
  readonly adminMode = input(false);
  readonly saved = output<BackupTarget>();

  readonly typeOptions = Object.entries(targetTypeLabels()) as Array<[BackupTargetType, string]>;
  readonly t = {
    customer: $localize`:@@backup-manager-customer:Customer`,
    colName: $localize`:@@backup-manager-name:Name`,
    colType: $localize`:@@backup-manager-type:Type`,
    create: $localize`:@@backup-manager-createTarget:Add backup target`,
    editTitle: $localize`:@@backup-manager-editTarget:Edit backup target`,
    general: $localize`:@@backup-manager-general:General`,
    isDefault: $localize`:@@backup-manager-useAsDefault:Default for new and unassigned plans`,
    ftpWarning: $localize`:@@backup-manager-ftpWarning:FTP sends the login data unencrypted. The backups themselves are always encrypted. Use SFTP or FTPS if the provider offers it.`,
    httpWarning: $localize`:@@backup-manager-httpWarning:This address is not encrypted (http). The login data can be read on the way. The backups themselves are always encrypted.`,
    save: $localize`:@@backup-manager-save:Save`,
    saved: $localize`:@@backup-manager-targetSaved:The backup target was saved.`,
  };
  readonly isPlainHttp = isPlainHttp;

  readonly error = signal<string | null>(null);
  readonly busy = toSignal(this.facade.busy$('saveTarget'), { initialValue: false });
  form = targetForm(null);

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const target = this.target();

      untracked(() => {
        this.form = targetForm(target);

        if (!target) this.form.userId = this.customerId();

        this.error.set(null);
      });
    });
    this.facade
      .changed$('saveTarget')
      .pipe(takeUntilDestroyed())
      .subscribe((target) => {
        this.open.set(false);
        this.notify.success(this.t.saved);
        this.saved.emit(target);
      });
    this.facade
      .refused$('saveTarget')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.error.set(message));
    inject(DestroyRef).onDestroy(() => this.facade.closeView('targetForm'));
  }

  canSave(): boolean {
    return (
      isTargetFormComplete(this.form, this.target()?.storedCredentials ?? []) &&
      (!this.adminMode() || !!this.form.userId)
    );
  }

  save(): void {
    const { form } = this;
    const target = this.target();
    const admin = this.adminMode();
    const config = targetConfig(form);
    const credentials = targetCredentials(form);
    const name = form.name.trim();

    this.error.set(null);

    if (target) {
      const input = { name, config, ...(Object.keys(credentials).length > 0 ? { credentials } : {}) };

      this.facade.change({ kind: 'saveTarget', targetId: target.id, input, admin });
    } else {
      const owner = admin ? { userId: form.userId } : {};
      const input = { name, type: form.type, config, credentials, isDefault: form.isDefault, ...owner };

      this.facade.change({ kind: 'saveTarget', targetId: null, input, admin });
    }
  }
}
