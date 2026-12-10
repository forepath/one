import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

/** Text of the downloaded file: one code per line, with a short header. */
export function backupCodesFileText(codes: readonly string[], productName: string, generatedAt: Date): string {
  return [
    $localize`:@@featureBackupCodes-fileTitle:${productName}:product: backup codes`,
    $localize`:@@featureBackupCodes-fileCreated:Created ${generatedAt.toISOString()}:createdAt:`,
    $localize`:@@featureBackupCodes-fileHint:Each code works once. Keep them somewhere safe.`,
    '',
    ...codes,
    '',
  ].join('\n');
}

/**
 * Freshly created backup codes: a grid with copy and download. The codes live only in the calling component's state
 * (never in NgRx or web storage) and are gone once the page is left.
 */
@Component({
  selector: 'identity-auth-backup-codes-list',
  imports: [FpcButtonComponent],
  templateUrl: './backup-codes-list.component.html',
  styleUrls: ['./backup-codes-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
})
export class IdentityBackupCodesListComponent {
  readonly codes = input.required<readonly string[]>();
  /** Product name for the file header and name. */
  readonly productName = input('Forepath');

  readonly copied = signal(false);

  async onCopy(): Promise<void> {
    try {
      await globalThis.navigator?.clipboard?.writeText(this.codes().join('\n'));
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copied.set(false);
    }
  }

  onDownload(): void {
    const text = backupCodesFileText(this.codes(), this.productName(), new Date());
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');

    link.href = url;
    link.download = `${
      this.productName()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-') || 'account'
    }-backup-codes.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
