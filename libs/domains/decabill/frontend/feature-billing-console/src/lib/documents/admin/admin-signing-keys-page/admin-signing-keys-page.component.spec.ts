import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AdminSigningKeysService,
  type SigningKeyResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { AdminSigningKeysPageComponent, signingKeyKindLabel } from './admin-signing-keys-page.component';

const key = (patch: Partial<SigningKeyResponse> = {}): SigningKeyResponse => ({
  id: 'k1',
  kind: 'platform_seal',
  ownerType: 'tenant',
  ownerId: null,
  algorithm: 'RSA-3072',
  subjectName: 'CN=Platform seal',
  fingerprint: 'AB:CD:EF',
  certificateSerial: '01',
  notBefore: '2026-01-01T00:00:00Z',
  notAfter: '2028-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
  retiredAt: null,
  ...patch,
});

describe('AdminSigningKeysPageComponent', () => {
  let service: Record<string, jest.Mock>;
  let notify: Record<string, jest.Mock>;

  function create() {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminSigningKeysService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(AdminSigningKeysPageComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    service = {
      list: jest.fn(() =>
        of({ items: [key(), key({ id: 'k0', retiredAt: '2026-06-01T00:00:00Z' })], total: 2, limit: 25, offset: 0 }),
      ),
      rotatePlatformKey: jest.fn(() => of(key({ id: 'k2' }))),
      downloadRootCertificates: jest.fn(() => of(new Blob(['pem']))),
    };
  });

  it('lists the keys with status and fingerprint', async () => {
    const { fixture, component, element } = create();

    await fixture.whenStable();
    fixture.detectChanges();
    expect(service['list']).toHaveBeenCalledWith(expect.objectContaining({ kind: null, offset: 0 }));
    expect(component.total()).toBe(2);
    expect(element.textContent).toContain('CN=Platform seal');
    expect(element.textContent).toContain('AB:CD:EF');

    const state = component.columns[0].state as NonNullable<(typeof component.columns)[0]['state']>;

    expect(state(key())?.tone).toBe('success');
    expect(state(key({ retiredAt: '2026-06-01T00:00:00Z' }))?.tone).toBe('neutral');
  });

  it('filters by kind', async () => {
    const { fixture, component } = create();

    component.setKind('signer');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(service['list']).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'signer' }));

    component.setKind('nonsense');
    expect(component.kind()).toBe('');
  });

  it('copies the fingerprint', () => {
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.assign(navigator, { clipboard: { writeText } });

    const { component } = create();

    component.onRowAction(key(), 'copy-fingerprint');
    expect(writeText).toHaveBeenCalledWith('AB:CD:EF');
  });

  it('rotates the platform key and reloads', () => {
    const { component } = create();

    service['list'].mockClear();
    component.rotateOpen.set(true);
    component.confirmRotate();

    expect(service['rotatePlatformKey']).toHaveBeenCalled();
    expect(component.rotateOpen()).toBe(false);
    expect(notify['success']).toHaveBeenCalled();
    expect(service['list']).toHaveBeenCalled();
  });

  it('shows rotation errors', () => {
    service['rotatePlatformKey'].mockReturnValue(throwError(() => ({ error: { message: 'Forbidden resource' } })));

    const { component } = create();

    component.confirmRotate();
    expect(notify['error']).toHaveBeenCalledWith('Forbidden resource');
  });

  it('downloads the root certificates as PEM', () => {
    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const { component } = create();

    component.downloadRootCertificates();
    expect(service['downloadRootCertificates']).toHaveBeenCalled();
    expect(component.downloadingRoots()).toBe(false);
  });

  it('labels the kinds', () => {
    expect(signingKeyKindLabel('tenant_ca')).toBe('Tenant root');
  });
});
