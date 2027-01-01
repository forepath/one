import { inject, Injectable } from '@angular/core';
import { copyText } from '@forepath/shared/frontend/util-download';

import { NotifyService } from './notify.service';

/** Copies texts to the clipboard and tells the person if it worked, everywhere with the same words. */
@Injectable({ providedIn: 'root' })
export class ClipboardService {
  private readonly notify = inject(NotifyService);

  /** Resolves with `true` if the text was copied. An empty text does nothing. */
  async copy(text: string | null | undefined): Promise<boolean> {
    if (!text) return false;

    const isCopied = await copyText(text);

    if (isCopied) this.notify.success($localize`:@@sharedClipboard-copied:Copied to the clipboard.`);
    else this.notify.error($localize`:@@sharedClipboard-failed:Could not copy to the clipboard.`);

    return isCopied;
  }
}
