import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SIGNING_KEY_KINDS, type SigningKeyKind, type SigningKeyResponse } from '@decabill/signing-api';
import { dbCopyIdItem } from '@forepath/decabill/frontend/ui-texts';
import {
  fpcCopyText,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  type FpcMenuItem,
  fpcServerPaging,
  FpcTableCellDirective,
} from '@forepath/shared/frontend/ui-components';

import { SIGNING_KEY_COLUMNS } from '../../constants/signing-key-columns.constants';
import { describeKeyKind } from '../../labels/signing-key.labels';
import { SigningKeysFacade } from '../../state/signing-keys/signing-keys.facade';

const COPY_FINGERPRINT = 'copy-fingerprint';

/** Root, platform seal and signer keys of the tenant. Only public data. */
@Component({
  selector: 'decabill-signing-key-list',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './signing-key-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
})
export class SigningKeyListComponent {
  protected readonly facade = inject(SigningKeysFacade);

  protected readonly title = $localize`:@@signing-keys-title:Signing keys`;
  protected readonly kindLabel = $localize`:@@signing-keys-kindFilter:Kind`;
  protected readonly allKindsLabel = $localize`:@@signing-keys-allKinds:All kinds`;
  protected readonly copyLabel = $localize`:@@signing-keys-copyFingerprint:Copy fingerprint`;
  protected readonly searchLabel = $localize`:@@signing-keys-search:Search name, fingerprint or serial`;

  protected readonly columns = SIGNING_KEY_COLUMNS;
  protected readonly kinds = SIGNING_KEY_KINDS.map((id) => ({ id, label: describeKeyKind(id) }));
  protected readonly kind = signal<SigningKeyKind | ''>('');
  protected readonly paging = fpcServerPaging(
    ({ search, page, pageSize }) =>
      this.facade.loadKeys({ kind: this.kind() || null, search, limit: pageSize, offset: (page - 1) * pageSize }),
    { url: 'key-', filters: () => this.kind() },
  );

  protected readonly rowMenu = (): FpcMenuItem[] => [
    { id: COPY_FINGERPRINT, label: this.copyLabel, icon: 'fingerprint' },
    dbCopyIdItem(),
  ];

  protected setKind(kind: string): void {
    this.kind.set(SIGNING_KEY_KINDS.find((known) => known === kind) ?? '');
  }

  protected runAction(key: SigningKeyResponse, action: string): void {
    if (action === COPY_FINGERPRINT) this.copyFingerprint(key);
  }

  protected copyFingerprint({ fingerprint }: SigningKeyResponse): void {
    fpcCopyText(fingerprint);
  }
}
