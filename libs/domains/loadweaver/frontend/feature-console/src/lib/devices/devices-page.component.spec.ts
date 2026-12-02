import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type ClusterRole,
  ConsoleAccessFacade,
  ConsoleRemoteAccessFacade,
  RemoteAccessService,
  type VpnClient,
} from '@forepath/loadweaver/frontend/data-access-console';
import { of, throwError } from 'rxjs';

import { accessStub, facadeStub } from '../testing';

import { LoadweaverDevicesPageComponent } from './devices-page.component';

const device = (overrides: Partial<VpnClient> = {}): VpnClient => ({
  id: 'd1',
  kind: 'user',
  name: 'laptop',
  owner: 'alice',
  address: '100.64.0.2',
  subnets: [],
  groups: ['staff'],
  effectiveGroups: ['staff-restricted'],
  restrictions: { staff: ['disk encryption off'] },
  status: 'active',
  createdAt: '2026-10-01T10:00:00.000Z',
  expiresAt: '2027-01-01T10:00:00.000Z',
  revokedAt: null,
  lastHandshakeAt: null,
  lastEndpoint: null,
  ...overrides,
});

describe('LoadweaverDevicesPageComponent', () => {
  let fixture: ComponentFixture<LoadweaverDevicesPageComponent>;
  let facade: ReturnType<typeof facadeStub>;
  let remoteAccess: { revoke: jest.Mock };

  async function setup(clusterRole: ClusterRole | null = null) {
    remoteAccess = {
      revoke: jest
        .fn()
        .mockImplementationOnce(() => of(undefined))
        .mockImplementationOnce(() => throwError(() => ({ status: 403, error: { message: 'Not yours' } }))),
    };
    facade = facadeStub(
      {
        devices$: [
          device({
            posture: {
              reportedAt: '2026-10-20T10:00:00.000Z',
              platform: 'macos',
              osVersion: '15.1',
              appVersion: null,
              diskEncryption: false,
              firewall: true,
              screenLock: true,
              serialNumber: 'C02XK1ABJG5J',
              hostname: 'alice-mbp',
              integrations: [
                {
                  integration: 'intune',
                  type: 'intune',
                  category: 'mdm',
                  status: 'non-compliant',
                  reasons: ['Intune: not compliant with its compliance policies'],
                  checkedAt: '2026-10-20T10:00:00.000Z',
                  staleAt: '2999-01-01T00:00:00.000Z',
                },
              ],
              certificate: null,
            },
          }),
          device({ id: 'd2', name: 'old', status: 'revoked', restrictions: {} }),
        ],
        all$: false,
        loading$: false,
        error$: null,
        revoking$: null,
        revokeError$: null,
        restrictedCount$: 1,
      },
      ['load', 'revoke'],
    );

    await TestBed.configureTestingModule({
      imports: [LoadweaverDevicesPageComponent],
      providers: [
        { provide: ConsoleRemoteAccessFacade, useValue: facade },
        { provide: RemoteAccessService, useValue: remoteAccess },
        { provide: ConsoleAccessFacade, useValue: accessStub({ userId: 'u', clusterRole, projects: {} }) },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoadweaverDevicesPageComponent);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;

  it('lists the caller’s devices with posture and shows how to enroll', async () => {
    await setup();

    const component = fixture.componentInstance;
    const list = el().querySelector('[data-testid="devices-list"]')?.textContent ?? '';

    expect(facade['load']).toHaveBeenCalledWith(false);
    expect(list).toContain('Restricted by posture');
    expect(list).toContain('staff: disk encryption off');

    const facts = el().querySelector('[data-testid="devices-posture-laptop"]')?.textContent ?? '';

    expect(facts).toContain('macos 15.1, serial C02XK1ABJG5J, alice-mbp');
    expect(facts).toContain('intune: not compliant');
    expect(facts).toContain('No device certificate');
    expect(el().querySelector('[data-testid="devices-revoke-old"]')).toBeNull();
    expect(el().querySelector('[data-testid="devices-scope"]')).toBeNull();
    expect(el().querySelector('[data-testid="devices-restricted"]')).not.toBeNull();

    // Enrolling is a modal opened from the header.
    expect(el().querySelector('[data-testid="devices-command"]')).toBeNull();
    (el().querySelector('[data-testid="devices-enroll-open"] button') as HTMLButtonElement).click();
    component.deviceName.set('work-laptop');
    fixture.detectChanges();
    expect((el().querySelector('[data-testid="devices-command"] input') as HTMLInputElement).value).toBe(
      'loadweaver vpn enroll --name work-laptop',
    );

    component.showAll(true);
    expect(facade['load']).toHaveBeenLastCalledWith(false);
  });

  it('puts Revoke into ⋮ (not for revoked devices) and searches the devices in the table', async () => {
    await setup();

    const component = fixture.componentInstance;

    expect(component.rowMenu(device()).map((item) => item.id)).toEqual(['revoke', 'copy-id']);
    expect(component.rowMenu(device({ status: 'revoked' })).map((item) => item.id)).toEqual(['copy-id']);
    expect(el().querySelector('[data-testid="fpc-data-table-state"]')?.getAttribute('aria-label')).toBe('Active');
    expect(el().querySelector('fpc-lane-header')).toBeNull();
    component.search.set('OLD');
    fixture.detectChanges();
    expect(component.filtered().map((d) => d.name)).toEqual(['old']);

    component.search.set('nothing');
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="fpc-data-table-no-matches"]')).not.toBeNull();
  });

  it('revokes the selected devices one by one and reports each result (one denied)', async () => {
    await setup('infra-operator');

    const component = fixture.componentInstance;

    component.selected.set(['d1', 'd2']);
    expect(component.canRevokeSelection()).toBe(false); // d2 is revoked already
    component.selected.set(['d1']);
    expect(component.canRevokeSelection()).toBe(true);

    // Two revocable devices: the first one succeeds, the second one is denied.
    (facade['devices$'] as unknown as { next: (v: VpnClient[]) => void }).next([
      device(),
      device({ id: 'd3', name: 'desk', restrictions: {} }),
    ]);
    component.selected.set(['d1', 'd3']);
    await component.revokeSelected();

    expect(remoteAccess.revoke).toHaveBeenCalledTimes(2);
    expect(component.bulkResult()?.tone).toBe('warning');
    expect(component.bulkResult()?.message).toContain('desk');
    expect(component.selected()).toEqual([]);
  });

  it('lets infra roles list every client and revokes after confirmation', async () => {
    await setup('infra-operator');

    const component = fixture.componentInstance;

    expect(el().querySelector('[data-testid="devices-scope"]')).not.toBeNull();
    component.showAll(true);
    expect(facade['load']).toHaveBeenLastCalledWith(true);

    component.revokeFor.set(device());
    expect(component.revokeMessage()).toContain('laptop');
    component.confirmRevoke();
    expect(facade['revoke']).toHaveBeenCalledWith('d1');
    expect(component.revokeFor()).toBeNull();
  });
});
