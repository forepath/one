import { signal } from '@angular/core';
import { fakeAsync, flush, TestBed, tick } from '@angular/core/testing';
import { AdminVehiclesService, VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { type ModalSwapState } from '@forepath/shared/frontend/util-modal-flow';
import { BehaviorSubject, of } from 'rxjs';

import { VehicleAttachmentsComponent } from './vehicle-attachments.component';

describe('VehicleAttachmentsComponent', () => {
  const saved = {
    id: 'f1',
    ownerType: 'fuel_entry',
    ownerId: 'e1',
    fileName: 'receipt.pdf',
    caption: null,
    contentType: 'application/pdf',
    byteSize: 1024,
    isImage: false,
    createdAt: '2026-12-01T00:00:00Z',
  };
  let facade: {
    attachments$: BehaviorSubject<unknown>;
    mutating$: BehaviorSubject<boolean>;
    mutationError$: BehaviorSubject<string | null>;
    mutationKind$: BehaviorSubject<string | null>;
    lastMutation$: BehaviorSubject<unknown>;
    viewTenantId$: BehaviorSubject<string | null>;
    load: jest.Mock;
    mutate: jest.Mock;
    clearMutation: jest.Mock;
  };
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };

  function create(inputs: Record<string, unknown> = {}) {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    facade = {
      attachments$: new BehaviorSubject<unknown>({ data: [saved], loading: false, error: null }),
      mutating$: new BehaviorSubject(false),
      mutationError$: new BehaviorSubject<string | null>(null),
      mutationKind$: new BehaviorSubject<string | null>(null),
      lastMutation$: new BehaviorSubject<unknown>(null),
      viewTenantId$: new BehaviorSubject<string | null>(null),
      load: jest.fn(),
      mutate: jest.fn(),
      clearMutation: jest.fn(),
    };
    TestBed.configureTestingModule({
      imports: [VehicleAttachmentsComponent],
      providers: [
        { provide: VehiclesFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        {
          provide: AdminVehiclesService,
          useValue: { previewAttachment: jest.fn(() => of(new Blob())), downloadAttachment: jest.fn() },
        },
      ],
    });
    const fixture = TestBed.createComponent(VehicleAttachmentsComponent);

    fixture.componentRef.setInput('ownerType', 'fuel_entry');
    fixture.componentRef.setInput('ownerId', 'e1');

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture;
  }

  function pick(component: VehicleAttachmentsComponent, name = 'pump.jpg'): void {
    const input = { files: [new File(['x'], name)] } as unknown as HTMLInputElement;

    component.onFileSelected({ target: input } as unknown as Event);
  }

  it('lists saved files and adds a picked file as a draft row that uploads with its caption', () => {
    const component = create().componentInstance;

    expect(component.rows()).toEqual([{ item: saved }]);

    pick(component);

    expect(component.rows()[1]).toEqual({ draft: { name: 'pump.jpg' } });

    component.caption = ' Fuel pump ';
    component.upload();

    expect(facade.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'uploadAttachment', ownerId: 'e1', caption: 'Fuel pump' }),
    );
  });

  it('discards the draft row with its trash and asks before deleting a saved file', fakeAsync(() => {
    const component = create().componentInstance;

    pick(component);
    component.removeRow(component.rows()[1]);

    expect(component.draft()).toBeNull();

    component.removeRow(component.rows()[0]);
    flush();

    expect(component.deleteTarget()).toEqual(saved);
    expect(component.confirmDeleteOpen()).toBe(true);
  }));

  it('swaps the delete confirmation with its host modal and marks the return as restoring', fakeAsync(() => {
    const hostOpen = signal(true);
    const hostSwap: ModalSwapState = { suspended: false };
    const component = create({ hostModalOpen: hostOpen, hostSwap }).componentInstance;

    component.askDelete(saved as never);

    expect(hostOpen()).toBe(false);

    tick(200);

    expect(component.confirmDeleteOpen()).toBe(true);

    component.confirmDeleteOpen.set(false);
    component.onOverlayOpenChange(false);
    flush();

    expect(hostOpen()).toBe(true);
    expect(hostSwap.restoring).toBe(true);
  }));

  it('toasts a finished upload', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    pick(component);
    component.upload();
    facade.lastMutation$.next({ kind: 'uploadAttachment', result: saved });
    fixture.detectChanges();

    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(component.draft()).toBeNull();
  });

  it('toasts a failed upload on a page (no host modal)', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    pick(component);
    component.upload();
    facade.mutationKind$.next('uploadAttachment');
    facade.mutationError$.next('Too large');
    fixture.detectChanges();

    expect(notify.error).toHaveBeenCalledWith('Too large');
    expect(component.error()).toBeNull();
  });

  it('keeps a failed upload inline inside a form dialog', () => {
    const fixture = create({ hostModalOpen: signal(true) });
    const component = fixture.componentInstance;

    pick(component);
    component.upload();
    facade.mutationKind$.next('uploadAttachment');
    facade.mutationError$.next('Too large');
    fixture.detectChanges();

    expect(notify.error).not.toHaveBeenCalled();
    expect(component.error()).toBe('Too large');
  });
});
