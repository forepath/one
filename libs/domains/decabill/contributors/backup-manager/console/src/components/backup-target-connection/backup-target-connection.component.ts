import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import type { BackupTargetForm } from '../../types/backup-forms.types';
import type { BackupTarget } from '../../types/backup-manager.types';

/** Where a target is. The fields write into the form of the dialog. */
@Component({
  selector: 'decabill-backup-target-connection',
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent, FpcFormSwitchComponent, FpcItemCardComponent],
  templateUrl: './backup-target-connection.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupTargetConnectionComponent {
  readonly form = input.required<BackupTargetForm>();
  /** The stored target, with the host keys it is known by. */
  readonly target = input<BackupTarget | null>(null);

  readonly t = {
    colAddress: $localize`:@@backup-manager-address:Address`,
    connection: $localize`:@@backup-manager-connection:Connection`,
    endpoint: $localize`:@@backup-manager-endpoint:Endpoint (empty for AWS)`,
    region: $localize`:@@backup-manager-region:Region`,
    bucket: $localize`:@@backup-manager-bucket:Bucket`,
    pathStyle: $localize`:@@backup-manager-pathStyle:Bucket name in the path instead of the host name`,
    host: $localize`:@@backup-manager-host:Server`,
    port: $localize`:@@backup-manager-port:Port`,
    folder: $localize`:@@backup-manager-restoreFolder:Folder`,
    implicitTls: $localize`:@@backup-manager-implicitTls:Encrypted from the start (implicit TLS, usually port 990)`,
    hostKeys: $localize`:@@backup-manager-hostKeys:Host keys`,
    hostKeysHint: $localize`:@@backup-manager-hostKeysHint:Leave empty to store the key of the server at the first connection. From then on only this key is accepted.`,
    fingerprints: $localize`:@@backup-manager-fingerprints:Stored host keys`,
  };
}
