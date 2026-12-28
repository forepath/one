import { orderSelectionFromQueryParams } from './order-selection-query.util';

const ADDON = '7f0c9c1e-5a51-4b55-9f7e-0d2c0b0f7a10';

describe('orderSelectionFromQueryParams', () => {
  it('takes over a complete selection', () => {
    expect(
      orderSelectionFromQueryParams({
        provider: 'hetzner',
        region: 'nbg1',
        serverType: 'cx33',
        osImage: 'debian-13',
        addons: `${ADDON},${ADDON}`,
      }),
    ).toEqual({
      requestedConfig: {
        provider: 'hetzner',
        region: 'nbg1',
        location: 'nbg1',
        serverType: 'cx33',
        osImage: 'debian-13',
      },
      addonIds: [ADDON],
    });
  });

  it('drops malformed values', () => {
    expect(
      orderSelectionFromQueryParams({
        provider: '<img src=x>',
        region: ['a', 'b'],
        serverType: '../etc',
        osImage: 'a b',
        addons: 'x,1',
      }),
    ).toBeNull();
    expect(orderSelectionFromQueryParams({ osImage: 'debian-13' })).toEqual({
      requestedConfig: { osImage: 'debian-13' },
      addonIds: [],
    });
    expect(orderSelectionFromQueryParams({ provider: 'aws', addons: `nope,${ADDON}` })).toEqual({
      requestedConfig: { provider: 'aws' },
      addonIds: [ADDON],
    });
  });

  it('takes over choices of the selected add-ons only', () => {
    expect(
      orderSelectionFromQueryParams({
        addons: ADDON,
        addonConfigs: `${ADDON}.MODE.all,${ADDON}.lower.x,${ADDON}.TEXT.<b>,8${ADDON.slice(1)}.MODE.all`,
      }),
    ).toEqual({ requestedConfig: {}, addonIds: [ADDON], addonConfigs: { [ADDON]: { MODE: 'all' } } });
  });

  it('is empty without selection params', () => {
    expect(orderSelectionFromQueryParams({ order: 'true', plan: ADDON })).toBeNull();
  });
});
