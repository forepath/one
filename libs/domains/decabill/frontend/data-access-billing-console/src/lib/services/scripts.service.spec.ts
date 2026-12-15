import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import type { ScriptResponse, CreateScriptDto, UpdateScriptDto } from '../types/billing.types';

import { ScriptsService } from './scripts.service';

describe('ScriptsService', () => {
  let service: ScriptsService;
  let httpMock: HttpTestingController;
  const apiUrl = 'http://localhost:3200/api';
  const mockConfig: ScriptResponse = {
    id: 'cfg-1',
    key: 'my-app',
    name: 'My App',
    provisioningMode: 'simple',
    dockerImage: 'nginx:alpine',
    containerPort: 8080,
    hostPort: 80,
    workDir: '/opt/custom-app',
    environmentVariables: [],
    isActive: true,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        {
          provide: ENVIRONMENT,
          useValue: {
            billing: {
              urls: {
                restApi: apiUrl,
              },
            },
          },
        },
      ],
    });

    service = TestBed.inject(ScriptsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('listScripts', () => {
    it('lists cloud init configs', (done) => {
      service.listScripts().subscribe((list) => {
        expect(list).toEqual([mockConfig]);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/scripts`);

      expect(req.request.method).toBe('GET');
      req.flush([mockConfig]);
    });

    it('includes pagination parameters when provided', (done) => {
      const params = { limit: 10, offset: 20 };

      service.listScripts(params).subscribe((list) => {
        expect(list).toEqual([mockConfig]);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/scripts?limit=10&offset=20`);

      expect(req.request.params.get('limit')).toBe('10');
      expect(req.request.params.get('offset')).toBe('20');
      req.flush([mockConfig]);
    });
  });

  describe('getScript', () => {
    it('returns a cloud init config by id', (done) => {
      service.getScript('cfg-1').subscribe((config) => {
        expect(config).toEqual(mockConfig);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/scripts/cfg-1`);

      expect(req.request.method).toBe('GET');
      req.flush(mockConfig);
    });
  });

  describe('createScript', () => {
    it('creates a cloud init config', (done) => {
      const dto: CreateScriptDto = {
        key: 'new-app',
        name: 'New App',
      };

      service.createScript(dto).subscribe((config) => {
        expect(config).toEqual(mockConfig);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/scripts`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(dto);
      req.flush(mockConfig);
    });
  });

  describe('updateScript', () => {
    it('updates a cloud init config', (done) => {
      const dto: UpdateScriptDto = { name: 'Updated' };

      service.updateScript('cfg-1', dto).subscribe((config) => {
        expect(config).toEqual(mockConfig);
        done();
      });

      const req = httpMock.expectOne(`${apiUrl}/scripts/cfg-1`);

      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(dto);
      req.flush(mockConfig);
    });
  });

  describe('deleteScript', () => {
    it('deletes a cloud init config', (done) => {
      service.deleteScript('cfg-1').subscribe(() => done());

      const req = httpMock.expectOne(`${apiUrl}/scripts/cfg-1`);

      expect(req.request.method).toBe('DELETE');
      req.flush(null);
    });
  });
});
