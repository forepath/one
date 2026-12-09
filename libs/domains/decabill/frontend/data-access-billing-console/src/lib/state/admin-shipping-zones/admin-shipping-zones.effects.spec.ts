import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { AdminShippingZonesService } from '../../services/admin-shipping-zones.service';

import {
  createAdminShippingZone,
  createAdminShippingZoneFailure,
  deleteAdminShippingZone,
  deleteAdminShippingZoneSuccess,
  loadAdminShippingZones,
  loadAdminShippingZonesSuccess,
  updateAdminShippingZone,
  updateAdminShippingZoneSuccess,
} from './admin-shipping-zones.actions';
import {
  createAdminShippingZone$,
  deleteAdminShippingZone$,
  loadAdminShippingZones$,
  updateAdminShippingZone$,
} from './admin-shipping-zones.effects';

describe('adminShippingZones effects', () => {
  let actions$: Observable<unknown>;
  let service: { list: jest.Mock; create: jest.Mock; update: jest.Mock; delete: jest.Mock };

  beforeEach(() => {
    service = { list: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() };

    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: AdminShippingZonesService, useValue: service }],
    });
  });

  it('loads the zones', (done) => {
    service.list.mockReturnValue(of([{ id: 'z1' }]));
    actions$ = of(loadAdminShippingZones());

    TestBed.runInInjectionContext(() => {
      loadAdminShippingZones$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminShippingZonesSuccess({ zones: [{ id: 'z1' }] as never }));
        done();
      });
    });
  });

  it('maps the server message of a rejected create', (done) => {
    service.create.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { statusCode: 400, message: 'Already in another shipping zone: DE, AT' },
          }),
      ),
    );
    actions$ = of(createAdminShippingZone({ dto: { name: 'EU' } as never }));

    TestBed.runInInjectionContext(() => {
      createAdminShippingZone$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(createAdminShippingZoneFailure({ error: 'Already in another shipping zone: DE, AT' }));
        done();
      });
    });
  });

  it('replaces a zone with PUT', (done) => {
    service.update.mockReturnValue(of({ id: 'z1', name: 'EU' }));
    actions$ = of(updateAdminShippingZone({ id: 'z1', dto: { name: 'EU' } as never }));

    TestBed.runInInjectionContext(() => {
      updateAdminShippingZone$(actions$, service as never).subscribe((action) => {
        expect(service.update).toHaveBeenCalledWith('z1', { name: 'EU' });
        expect(action).toEqual(updateAdminShippingZoneSuccess({ zone: { id: 'z1', name: 'EU' } as never }));
        done();
      });
    });
  });

  it('deletes a zone', (done) => {
    service.delete.mockReturnValue(of(undefined));
    actions$ = of(deleteAdminShippingZone({ id: 'z1' }));

    TestBed.runInInjectionContext(() => {
      deleteAdminShippingZone$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(deleteAdminShippingZoneSuccess({ id: 'z1' }));
        done();
      });
    });
  });
});
