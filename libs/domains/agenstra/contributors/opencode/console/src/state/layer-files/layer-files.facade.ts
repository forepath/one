import { Injectable, inject } from '@angular/core';
import { catchError, lastValueFrom, map, of, type Observable } from 'rxjs';

import { OpencodeLayerFilesService } from '../../services/opencode-layer-files.service';
import type {
  LayerFilesTarget,
  OpencodeLayerFileDto,
  OpencodeLayerFileEntryKind,
  OpencodeLayerFileListEntryDto,
} from '../../types/layer-files.types';

/** Files of a level. Each tree keeps what it shows, so nothing is kept here. */
@Injectable()
export class LayerFilesFacade {
  private readonly service = inject(OpencodeLayerFilesService);

  /** Entries of a directory, or none where it cannot be read. */
  listEntries(target: LayerFilesTarget, path: string): Promise<OpencodeLayerFileListEntryDto[]> {
    if (this.hasNoFiles(target)) return Promise.resolve([]);

    return lastValueFrom(
      this.service.listFiles(target, path).pipe(
        map(({ entries }) => entries),
        catchError(() => of([])),
      ),
    );
  }

  /** The file, or `null` where it cannot be read. */
  findFile(target: LayerFilesTarget, path: string): Observable<OpencodeLayerFileDto | null> {
    if (this.hasNoFiles(target)) return of(null);

    return this.service.getFile(target, path).pipe(catchError(() => of(null)));
  }

  /** The entry of this path, which is created where it does not exist, or `null` where that fails. */
  ensureFile(target: LayerFilesTarget, path: string): Observable<OpencodeLayerFileDto | null> {
    if (this.hasNoFiles(target)) return of(null);

    return this.service.ensureFile(target, path).pipe(catchError(() => of(null)));
  }

  createFile(
    target: LayerFilesTarget,
    path: string,
    entryKind: OpencodeLayerFileEntryKind,
    content = '',
  ): Observable<OpencodeLayerFileDto> {
    return this.service.createFile(this.requireFiles(target), path, entryKind, content);
  }

  saveFile(target: LayerFilesTarget, path: string, content: string): Observable<OpencodeLayerFileDto> {
    return this.service.saveFile(this.requireFiles(target), path, content);
  }

  /** Deletes an entry with everything below it. An entry that is already gone is no mistake. */
  async deleteFile(target: LayerFilesTarget, path: string): Promise<void> {
    if (this.hasNoFiles(target)) return;

    await lastValueFrom(this.service.deleteFile(target, path).pipe(catchError(() => of(null))));
  }

  private hasNoFiles({ scope, clientId }: LayerFilesTarget): boolean {
    return scope === 'workspace' && !clientId;
  }

  private requireFiles(target: LayerFilesTarget): LayerFilesTarget {
    if (this.hasNoFiles(target)) throw new Error('clientId is required');

    return target;
  }
}
