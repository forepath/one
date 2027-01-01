import { inject, Injectable } from '@angular/core';
import { saveFile } from '@forepath/shared/frontend/util-download';
import type { Observable } from 'rxjs';

import { NotifyService } from './notify.service';

/** Errors of file requests carry the answer of the server as a file. This returns it as the usual object. */
async function readAnswer(error: unknown): Promise<unknown> {
  const answer = (error as { error?: unknown } | null)?.error;

  if (!(answer instanceof Blob)) return error;

  try {
    return { status: (error as { status?: number }).status, error: JSON.parse(await answer.text()) };
  } catch {
    return null;
  }
}

/** Loads files and saves them, with the same message on errors everywhere. */
@Injectable({ providedIn: 'root' })
export class DownloadService {
  private readonly notify = inject(NotifyService);

  /**
   * Resolves with `true` once the browser has the file. Add `takeUntilDestroyed` to the request to stop it when the
   * person leaves the page.
   */
  save(request: Observable<Blob>, fileName: string): Promise<boolean> {
    return new Promise((resolve) => {
      request.subscribe({
        next: (file) => {
          saveFile(file, fileName);
          resolve(true);
        },
        error: async (error: unknown) => {
          try {
            this.notify.error(await readAnswer(error), {
              fallback: $localize`:@@sharedDownload-failed:The file could not be downloaded. Please try again.`,
            });
          } finally {
            resolve(false);
          }
        },
        complete: () => resolve(false),
      });
    });
  }
}
