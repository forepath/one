import {
  adminShipmentsReducer,
  initialAdminShipmentsState,
  loadAdminShipmentsSuccess,
  loadShipmentCarriersFailure,
  loadShipmentCarriersSuccess,
  mutateAdminShipment,
  mutateAdminShipmentFailure,
  mutateAdminShipmentSuccess,
} from './admin-shipments.state';

describe('adminShipmentsReducer', () => {
  const open = { id: 's1', status: 'open' } as never;
  const other = { id: 's2', status: 'open' } as never;

  it('tracks a change and replaces the changed shipment', () => {
    let state = adminShipmentsReducer(
      initialAdminShipmentsState,
      loadAdminShipmentsSuccess({ page: { items: [open, other], total: 2 } }),
    );

    state = adminShipmentsReducer(state, mutateAdminShipment({ mutation: { kind: 'deliver', id: 's1' } }));
    expect(state.mutating).toBe(true);

    const shipped = { id: 's1', status: 'shipped' } as never;

    state = adminShipmentsReducer(state, mutateAdminShipmentSuccess({ kind: 'ship', id: 's1', shipment: shipped }));
    expect(state.mutating).toBe(false);
    expect(state.items).toEqual([shipped, other]);
  });

  it('drops a deleted shipment and keeps errors', () => {
    let state = adminShipmentsReducer(
      initialAdminShipmentsState,
      loadAdminShipmentsSuccess({ page: { items: [open, other], total: 2 } }),
    );

    state = adminShipmentsReducer(state, mutateAdminShipmentSuccess({ kind: 'delete', id: 's1', shipment: null }));
    expect(state.items).toEqual([other]);
    expect(state.total).toBe(1);

    state = adminShipmentsReducer(
      state,
      mutateAdminShipmentFailure({ kind: 'ship', error: 'Tracking number missing' }),
    );
    expect(state.mutationError).toBe('Tracking number missing');
  });

  it('keeps the delivery services and says why they are missing', () => {
    const carriers = [{ code: 'dhl', label: 'DHL' }];

    expect(adminShipmentsReducer(undefined, loadShipmentCarriersSuccess({ carriers })).carriers).toEqual(carriers);
    expect(adminShipmentsReducer(undefined, loadShipmentCarriersFailure({ error: 'Offline' })).mutationError).toBe(
      'Offline',
    );
  });
});
