import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import type { BackupTargetForm } from '../../types/backup-forms.types';

/** Login of a target. The fields write into the form of the dialog, stored secrets are never shown. */
@Component({
  selector: 'decabill-backup-target-login',
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent, FpcItemCardComponent],
  templateUrl: './backup-target-login.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupTargetLoginComponent {
  readonly form = input.required<BackupTargetForm>();
  /** Names of the secrets that the server has. */
  readonly stored = input<readonly string[]>([]);

  readonly t = {
    login: $localize`:@@backup-manager-login:Login`,
    accessKeyId: $localize`:@@backup-manager-accessKeyId:Access key`,
    secretAccessKey: $localize`:@@backup-manager-secretAccessKey:Secret key`,
    username: $localize`:@@backup-manager-username:User name`,
    password: $localize`:@@backup-manager-password:Password`,
    method: $localize`:@@backup-manager-loginMethod:Sign in with`,
    key: $localize`:@@backup-manager-privateKey:Private key`,
    passphrase: $localize`:@@backup-manager-passphrase:Passphrase of the key`,
    keepSecret: $localize`:@@backup-manager-keepSecret:Stored, leave empty to keep it`,
  };

  isStored(key: string): boolean {
    return this.stored().includes(key);
  }

  secretPlaceholder(key: string): string {
    return this.isStored(key) ? this.t.keepSecret : '';
  }
}
