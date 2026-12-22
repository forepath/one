import { TestBed } from '@angular/core/testing';
import {
  MetersFacade,
  MetersService,
  type MeterResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { MetersPageComponent } from './meters-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const meter = (id: string, isActive = true): MeterResponse =>
  ({
    id,
    key: `key_${id}`,
    name: `Meter ${id}`,
    aggregator: 'max',
    defaultUnitPriceNet: 0.5,
    defaultIncludedUsage: 0,
    isActive,
  }) as MeterResponse;

describe('MetersPageComponent (data list)', () => {
  let service: { listMeters: jest.Mock; updateMeter: jest.Mock; deleteMeter: jest.Mock };
  let facade: Record<string, jest.Mock>;
  let component: MetersPageComponent;
  let notify: Record<'success' | 'error' | 'info' | 'warning' | 'result' | 'notify', jest.Mock>;
  let creating$: BehaviorSubject<boolean>;
  let deleting$: BehaviorSubject<boolean>;
  let mutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    creating$ = new BehaviorSubject(false);
    deleting$ = new BehaviorSubject(false);
    mutationError$ = new BehaviorSubject<string | null>(null);
    service = {
      listMeters: jest.fn(() => of([meter('m1'), meter('m2'), meter('m3', false)])),
      updateMeter: jest.fn(),
      deleteMeter: jest.fn(),
    };
    facade = {
      getMetersLoadingAny$: jest.fn(() => of(false)),
      getMetersCreating$: jest.fn(() => creating$),
      getMetersUpdating$: jest.fn(() => of(false)),
      getMetersDeleting$: jest.fn(() => deleting$),
      getMetersError$: jest.fn(() => of(null)),
      getMetersMutationError$: jest.fn(() => mutationError$),
      loadMeters: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: MetersFacade, useValue: facade },
        { provide: MetersService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new MetersPageComponent());
    TestBed.tick();
  });

  it('loads only the shown page (limit page size + 1 for hasNext), never the full list', () => {
    component.ngOnInit();

    expect(service.listMeters).toHaveBeenCalledTimes(1);
    expect(service.listMeters).toHaveBeenCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(component.meters()).toHaveLength(3);
    expect(component.list.hasNext()).toBe(false);
    expect(facade['loadMeters']).not.toHaveBeenCalled();

    service.listMeters.mockReturnValue(of(Array.from({ length: 26 }, (_, index) => meter(`p${index}`))));
    component.list.page.set(2);
    TestBed.tick();

    expect(service.listMeters).toHaveBeenLastCalledWith({ search: undefined, limit: 26, offset: 25 });
    expect(component.meters()).toHaveLength(25);
    expect(component.list.hasNext()).toBe(true);
  });

  it('has a State column first, the meter name as required name column, and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true, priority: 1 }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.rowMenu().map((item) => item.id)).toEqual(['edit', 'delete', 'copy-id']);
  });

  it('bulk Deactivate updates each active meter and reports per-item results (incl. denied)', async () => {
    service.updateMeter.mockImplementation((id: string) =>
      id === 'm2' ? throwError(() => ({ status: 403 })) : of(meter(id, false)),
    );
    component.selected.set(['m1', 'm2', 'm3']);

    await component.setActiveSelected(false);

    expect(service.updateMeter).toHaveBeenCalledTimes(2);
    expect(service.updateMeter).toHaveBeenCalledWith('m1', { isActive: false });
    expect(notify.result).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/1 done.*1 not allowed/) }),
    );
    expect(component.selected()).toEqual([]);
    expect(service.listMeters).toHaveBeenCalledTimes(2);
    expect(facade['loadMeters']).not.toHaveBeenCalled();
  });

  it('bulk Delete calls deleteMeter per meter', async () => {
    service.deleteMeter.mockImplementation((id: string) =>
      id === 'm3' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.selected.set(['m1', 'm3']);

    await component.deleteSelected();

    expect(service.deleteMeter).toHaveBeenCalledTimes(2);
    expect(notify.result).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'warning' }));
  });

  it('toasts a failed delete (load errors stay in the table) and a successful create', () => {
    component.ngOnInit();

    deleting$.next(true);
    mutationError$.next('Meter is in use');
    deleting$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Meter is in use');

    mutationError$.next(null);
    creating$.next(true);
    creating$.next(false);
    expect(notify.success).toHaveBeenCalledWith('Meter created.');
  });

  it('sends the explicit currency prices with create and edit (empty rows stay derived)', () => {
    facade['createMeter'] = jest.fn();
    facade['updateMeter'] = jest.fn();
    component.createForm = {
      ...component.createForm,
      key: 'traffic',
      name: 'Traffic',
      defaultUnitPriceNet: 0.01,
      prices: [
        { currency: 'USD', amount: '0.012' },
        { currency: 'GBP', amount: '' },
      ],
    };

    component.onSubmitCreate();

    expect(facade['createMeter']).toHaveBeenCalledWith(
      expect.objectContaining({ prices: [{ currency: 'USD', amount: 0.012 }] }),
    );

    component.openEditModal({ ...meter('m1'), prices: [{ currency: 'CHF', amount: 0.009 }] });
    expect(component.editForm.prices).toEqual([{ currency: 'CHF', amount: '0.009' }]);

    component.onSubmitEdit();

    expect(facade['updateMeter']).toHaveBeenCalledWith(
      'm1',
      expect.objectContaining({ prices: [{ currency: 'CHF', amount: 0.009 }] }),
    );
  });
});
