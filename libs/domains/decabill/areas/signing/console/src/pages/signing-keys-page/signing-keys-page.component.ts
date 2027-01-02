import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { SIGNING_AREA } from '@decabill/signing-api';
import {
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcPageHeaderComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';

import { SigningKeyListComponent } from '../../components/signing-key-list/signing-key-list.component';
import { SigningKeysFacade } from '../../state/signing-keys/signing-keys.facade';

/**
 * Keys that documents of the tenant are signed with. Administrators can replace the key of the platform seal and download
 * the root certificates, so that PDF readers trust them.
 */
@Component({
  selector: 'decabill-signing-keys-page',
  imports: [FpcButtonComponent, FpcConfirmDialogComponent, FpcPageHeaderComponent, SigningKeyListComponent],
  templateUrl: './signing-keys-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SigningKeysPageComponent {
  protected readonly facade = inject(SigningKeysFacade);

  protected readonly title = $localize`:@@signing-keys-title:Signing keys`;
  protected readonly downloadLabel = $localize`:@@signing-keys-downloadRoots:Download root certificates`;
  protected readonly rotateLabel = $localize`:@@signing-keys-rotate:Rotate platform key`;
  protected readonly rotateTitle = $localize`:@@signing-keys-rotateTitle:Rotate the platform key?`;
  protected readonly rotateMessage = $localize`:@@signing-keys-rotateMessage:The current platform seal key is retired and a new one seals all documents from now on. Documents sealed before keep verifying with the retired key.`;
  protected readonly rotateConfirmLabel = $localize`:@@signing-keys-rotateConfirm:Rotate`;
  protected readonly isRotateOpen = signal(false);

  constructor() {
    liveReload(SIGNING_AREA, () => this.facade.reloadKeys());

    let wasRotating = false;

    effect(() => {
      const isRotating = this.facade.isRotating();

      // Done or refused, in both cases a message tells it.
      if (wasRotating && !isRotating) untracked(() => this.isRotateOpen.set(false));

      wasRotating = isRotating;
    });
  }
}
