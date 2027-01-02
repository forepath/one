import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import type { LayerFilesTarget } from '../types/layer-files.types';

import { OpencodeLayerFilesService } from './opencode-layer-files.service';

describe('OpencodeLayerFilesService', () => {
  let service: OpencodeLayerFilesService;
  let http: HttpTestingController;
  const requestOf = (call: Observable<unknown>) => {
    call.subscribe();
    const { request } = http.expectOne(() => true);

    return [request.method, request.urlWithParams, request.body];
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        OpencodeLayerFilesService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
      ],
    });
    service = TestBed.inject(OpencodeLayerFilesService);
    http = TestBed.inject(HttpTestingController);
  });

  it.each<[LayerFilesTarget, string]>([
    [{ scope: 'global', clientId: null }, '/api/admin/opencode/config/files'],
    [{ scope: 'workspace', clientId: 'c' }, '/api/clients/c/opencode/config/files'],
  ])('reads and changes the files of a level', (target, url) => {
    expect(requestOf(service.listFiles(target))).toEqual(['GET', `${url}?path=.`, null]);
    expect(requestOf(service.createFile(target, 'a', 'directory'))).toEqual([
      'POST',
      url,
      { path: 'a', entryKind: 'directory', content: '' },
    ]);
    expect(requestOf(service.ensureFile(target, 'a'))).toEqual(['POST', `${url}/ensure`, { path: 'a' }]);
    expect(requestOf(service.getFile(target, 'a b/c#.md'))).toEqual(['GET', `${url}/a%20b/c%23.md`, null]);
    expect(requestOf(service.saveFile(target, 'a', 'text'))).toEqual(['PUT', `${url}/a`, { content: 'text' }]);
    expect(requestOf(service.deleteFile(target, 'a'))).toEqual(['DELETE', `${url}/a`, null]);
  });
});
