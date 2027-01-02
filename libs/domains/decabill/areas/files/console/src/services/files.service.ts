import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AdminFileManagerListParams,
  AdminFileManagerListResponse,
  AdminFileVerifyResponse,
} from '@decabill/files-api';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { map, type Observable } from 'rxjs';

import type { DownloadedFile } from '../types/downloaded-file.types';
import { createFileParams } from '../utils/file-params.utils';

/** Requests of the file explorer. */
@Injectable()
export class FilesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_URL)}/admin/billing/files`;

  listFolder(params: AdminFileManagerListParams): Observable<AdminFileManagerListResponse> {
    return this.http.get<AdminFileManagerListResponse>(this.url, { params: createFileParams(params) });
  }

  /** The server only compares the file and does not store it. */
  verifyFile(file: File): Observable<AdminFileVerifyResponse> {
    const body = new FormData();

    body.append('document', file, file.name);

    return this.http.post<AdminFileVerifyResponse>(`${this.url}/verify`, body);
  }

  downloadFile(params: AdminFileManagerListParams): Observable<Blob> {
    return this.http.get(`${this.url}/download`, { params: createFileParams(params), responseType: 'blob' });
  }

  downloadByDocumentId(documentId: string): Observable<DownloadedFile> {
    return this.http
      .get(`${this.url}/by-document-id`, {
        params: new HttpParams().set('documentId', documentId.trim()),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map(({ body, headers }) => {
          const match = /filename="([^"]+)"/i.exec(headers.get('Content-Disposition') ?? '');

          return { blob: body ?? new Blob(), fileName: match?.[1]?.trim() || 'download' };
        }),
      );
  }

  /** A folder as a zip file. */
  downloadArchive(params: AdminFileManagerListParams): Observable<Blob> {
    return this.http.get(`${this.url}/archive`, { params: createFileParams(params), responseType: 'blob' });
  }
}
