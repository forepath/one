import {
  createAdminShippingZone,
  createAdminShippingZoneSuccess,
  deleteAdminShippingZoneSuccess,
  loadAdminShippingZones,
  loadAdminShippingZonesSuccess,
  updateAdminShippingZone,
  updateAdminShippingZoneFailure,
  updateAdminShippingZoneSuccess,
} from './admin-shipping-zones.actions';
import { adminShippingZonesReducer, initialAdminShippingZonesState } from './admin-shipping-zones.reducer';

describe('adminShippingZonesReducer', () => {
  const zone = (id: string, name: string, position = 0) => ({ id, name, position }) as never;

  it('stores the loaded zones sorted by position and name', () => {
    const loading = adminShippingZonesReducer(initialAdminShippingZonesState, loadAdminShippingZones());

    expect(loading.loading).toBe(true);

    const state = adminShippingZonesReducer(
      loading,
      loadAdminShippingZonesSuccess({ zones: [zone('b', 'World', 1), zone('c', 'EU'), zone('a', 'DACH')] }),
    );

    expect(state.zones.map((item: { id: string }) => item.id)).toEqual(['a', 'c', 'b']);
    expect(state).toEqual(expect.objectContaining({ loaded: true, loading: false, error: null }));
  });

  it('tracks saving and applies create, update and delete', () => {
    const base = { ...initialAdminShippingZonesState, zones: [zone('a', 'DACH')] };
    const saving = adminShippingZonesReducer(base, createAdminShippingZone({ dto: {} as never }));

    expect(saving).toEqual(expect.objectContaining({ saving: true, saveError: null }));

    const created = adminShippingZonesReducer(saving, createAdminShippingZoneSuccess({ zone: zone('b', 'EU') }));

    expect(created.saving).toBe(false);
    expect(created.zones.map((item: { id: string }) => item.id)).toEqual(['a', 'b']);

    const updated = adminShippingZonesReducer(
      created,
      updateAdminShippingZoneSuccess({ zone: zone('a', 'Zone A', 5) }),
    );

    expect(updated.zones.map((item: { name: string }) => item.name)).toEqual(['EU', 'Zone A']);

    const deleted = adminShippingZonesReducer(updated, deleteAdminShippingZoneSuccess({ id: 'b' }));

    expect(deleted.zones.map((item: { id: string }) => item.id)).toEqual(['a']);
  });

  it('keeps the list and stores the save error of a failed mutation', () => {
    const base = { ...initialAdminShippingZonesState, zones: [zone('a', 'DACH')] };
    const saving = adminShippingZonesReducer(base, updateAdminShippingZone({ id: 'a', dto: {} as never }));
    const failed = adminShippingZonesReducer(
      saving,
      updateAdminShippingZoneFailure({ error: 'Already in another shipping zone: DE' }),
    );

    expect(failed).toEqual(
      expect.objectContaining({ saving: false, saveError: 'Already in another shipping zone: DE', error: null }),
    );
    expect(failed.zones).toHaveLength(1);
  });
});
