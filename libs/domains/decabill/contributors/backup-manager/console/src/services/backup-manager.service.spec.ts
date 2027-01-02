import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import type { Observable } from 'rxjs';

import { planForm, planInput } from '../utils/backup-plan-form.utils';

import { BackupManagerService } from './backup-manager.service';

const PLAN_INPUT = planInput(planForm(null));
const ADDON = '/contributor/addon/backup-manager';
const ITEM = '/subscriptions/s%2F1/items/i/backup-manager';

describe('BackupManagerService', () => {
  let service: BackupManagerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
        BackupManagerService,
      ],
    });
    service = TestBed.inject(BackupManagerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const target = { name: 'T', type: 'ftp', config: {} } as const;
  const restore = { scope: 'files' } as never;

  it.each<[string, (service: BackupManagerService) => Observable<unknown>, string, string, unknown]>([
    ['overview', (s) => s.getOverview('s/1', 'i', false), 'GET', ITEM, null],
    ['options', (s) => s.getContentOptions('s/1', 'i', true), 'GET', `/admin/billing${ITEM}/content-options`, null],
    ['setup', (s) => s.retrySetup('s/1', 'i', false), 'POST', `${ITEM}/setup`, {}],
    ['new plan', (s) => s.savePlan('s/1', 'i', null, PLAN_INPUT, false), 'POST', `${ITEM}/plans`, PLAN_INPUT],
    ['plan', (s) => s.savePlan('s/1', 'i', 'p', PLAN_INPUT, false), 'PUT', `${ITEM}/plans/p`, PLAN_INPUT],
    ['plan deletion', (s) => s.deletePlan('s/1', 'i', 'p', false), 'DELETE', `${ITEM}/plans/p`, null],
    ['backup now', (s) => s.runPlan('s/1', 'i', 'p', false), 'POST', `${ITEM}/plans/p/run`, {}],
    ['kit', (s) => s.createRecoveryKit('s/1', 'i', { code: '1' }), 'POST', `${ITEM}/recovery-kit`, { code: '1' }],
    ['services', (s) => s.listServices(true, 'u'), 'GET', `/admin/billing${ADDON}/services?userId=u`, null],
    ['own services', (s) => s.listServices(false, 'u'), 'GET', `${ADDON}/services`, null],
    ['targets', (s) => s.listTargets(true, ''), 'GET', `/admin/billing${ADDON}/targets`, null],
    ['new target', (s) => s.createTarget(target, false), 'POST', `${ADDON}/targets`, target],
    ['target', (s) => s.updateTarget('t', target, false), 'PUT', `${ADDON}/targets/t`, target],
    ['target deletion', (s) => s.deleteTarget('t', false), 'DELETE', `${ADDON}/targets/t`, null],
    ['default', (s) => s.setDefaultTarget('t', false), 'POST', `${ADDON}/targets/t/default`, {}],
    ['test', (s) => s.testTarget('t', 'i', false), 'POST', `${ADDON}/targets/t/test`, { subscriptionItemId: 'i' }],
    ['backup', (s) => s.getBackup('b', false), 'GET', `${ADDON}/backups/b`, null],
    ['cancel', (s) => s.cancelBackup('b', false), 'POST', `${ADDON}/backups/b/cancel`, {}],
    ['deletion', (s) => s.deleteBackup('b', true, false), 'DELETE', `${ADDON}/backups/b?keepData=true`, null],
    ['folder', (s) => s.listFolder('b', '/etc', null, false), 'GET', `${ADDON}/backups/b/browse?path=/etc`, null],
    [
      'folder via another service',
      (s) => s.listFolder('b', '/', 'i', false),
      'GET',
      `${ADDON}/backups/b/browse?path=/&viaItemId=i`,
      null,
    ],
    ['restore', (s) => s.startRestore('b', restore, false), 'POST', `${ADDON}/backups/b/restore`, restore],
    ['restore details', (s) => s.getRestore('r', false), 'GET', `${ADDON}/restores/r`, null],
    ['end of a restore', (s) => s.cancelRestore('r', false), 'POST', `${ADDON}/restores/r/cancel`, {}],
    [
      'backups of a customer',
      (s) => s.listBackups({ search: 'x', userId: 'u', limit: 10, offset: 20 }, true),
      'GET',
      `/admin/billing${ADDON}/backups?search=x&userId=u&limit=10&offset=20`,
      null,
    ],
    [
      'own restores, without a search',
      (s) => s.listRestores({ search: 'x', userId: 'u', subscriptionItemId: 'i' }, false),
      'GET',
      `${ADDON}/restores?subscriptionItemId=i&limit=50&offset=0`,
      null,
    ],
  ])('%s', (_case, call, method, url, body) => {
    call(service).subscribe();

    const { request } = http.expectOne(`/api${url}`);

    expect([request.method, request.body]).toEqual([method, body]);
  });
});
