import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type {
  LayerFilesTarget,
  OpencodeLayerFileDto,
  OpencodeLayerFileEntryKind,
  OpencodeLayerFileListDto,
} from '../types/layer-files.types';

/** Files that belong to the configuration of all workspaces or of one workspace. */
@Injectable()
export class OpencodeLayerFilesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  listFiles(target: LayerFilesTarget, path = '.'): Observable<OpencodeLayerFileListDto> {
    return this.http.get<OpencodeLayerFileListDto>(this.filesUrl(target), {
      params: new HttpParams().set('path', path),
    });
  }

  createFile(
    target: LayerFilesTarget,
    path: string,
    entryKind: OpencodeLayerFileEntryKind,
    content = '',
  ): Observable<OpencodeLayerFileDto> {
    return this.http.post<OpencodeLayerFileDto>(this.filesUrl(target), { path, entryKind, content });
  }

  /** Answers the entry of this path and creates it first where it does not exist. */
  ensureFile(target: LayerFilesTarget, path: string): Observable<OpencodeLayerFileDto> {
    return this.http.post<OpencodeLayerFileDto>(`${this.filesUrl(target)}/ensure`, { path });
  }

  getFile(target: LayerFilesTarget, path: string): Observable<OpencodeLayerFileDto> {
    return this.http.get<OpencodeLayerFileDto>(this.fileUrl(target, path));
  }

  saveFile(target: LayerFilesTarget, path: string, content: string): Observable<OpencodeLayerFileDto> {
    return this.http.put<OpencodeLayerFileDto>(this.fileUrl(target, path), { content });
  }

  deleteFile(target: LayerFilesTarget, path: string): Observable<{ ok: true }> {
    return this.http.delete<{ ok: true }>(this.fileUrl(target, path));
  }

  private filesUrl({ scope, clientId }: LayerFilesTarget): string {
    return scope === 'global'
      ? `${this.apiUrl}/admin/opencode/config/files`
      : `${this.apiUrl}/clients/${clientId}/opencode/config/files`;
  }

  private fileUrl(target: LayerFilesTarget, path: string): string {
    return `${this.filesUrl(target)}/${path.split('/').map(encodeURIComponent).join('/')}`;
  }
}
