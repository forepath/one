import { isAvailable, isFailed, mapStatus, readError, sumPrices, toSeedName } from './dataforest.utils';

describe('readError', () => {
  it('adds the messages of the fields', () => {
    expect(
      readError({ code: 'ERR', message: 'Failed', details: [{ message: 'a' }, { field: 'x' }, { message: 'b' }] }),
    ).toEqual({ code: 'ERR', message: 'Failed: a; b' });
  });

  it('accepts answers without details and without a body', () => {
    expect(readError({ code: 'ERR', message: 'Failed', details: 'x' })).toEqual({ code: 'ERR', message: 'Failed' });
    expect(readError(undefined)).toEqual({ code: undefined, message: undefined });
  });
});

describe('states', () => {
  it('only counts a named stock as available', () => {
    expect(isAvailable({ capacity_status: 'available' })).toBe(true);
    expect(isAvailable({ capacity_status: 'insufficient' })).toBe(false);
    expect(isAvailable(undefined)).toBe(false);
  });

  it('counts canceled actions as failed', () => {
    expect(['failed', 'canceled', 'running', undefined].map((status) => isFailed({ status }))).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('sumPrices', () => {
  it('adds server and address', () => {
    expect(sumPrices('3.0672', '0.5', 4)).toBe(3.5672);
    expect(sumPrices('0.004914', '0.000801', 6)).toBe(0.005715);
  });

  it.each([
    [undefined, '1'],
    ['1', ' '],
    ['x', '1'],
    ['0', '0'],
  ])('knows no price for %j and %j', (server, address) => {
    expect(sumPrices(server, address, 4)).toBeUndefined();
  });
});

describe('toSeedName', () => {
  it.each([
    ['My Server_1', 'my-server-1'],
    ['a', 'server-a'],
    ['!!!', 'server'],
    ['x'.repeat(80), 'x'.repeat(50)],
  ])('turns "%s" into "%s"', (name, expected) => {
    expect(toSeedName(name)).toBe(expected);
  });
});

describe('mapStatus', () => {
  it.each([
    ['seed.create', 'initializing'],
    ['seed.rebuild', 'initializing'],
    ['seed.destroy', 'deleting'],
    ['seed.resize', 'migrating'],
    ['seed.restore', 'migrating'],
    ['seed.start', 'starting'],
    ['seed.reboot', 'starting'],
    ['seed.reset', 'starting'],
    ['seed.stop', 'stopping'],
    ['seed.shutdown', 'stopping'],
    ['seed.other', 'running'],
  ])('lets the action %s decide before the state', (type, expected) => {
    expect(mapStatus({ id: '1', state: 'running', active_action: { type } })).toBe(expected);
  });

  it.each([
    ['running', 'running'],
    ['stopped', 'off'],
    ['processing', 'initializing'],
    [undefined, 'unknown'],
  ])('maps the state %s without an action', (state, expected) => {
    expect(mapStatus({ id: '1', state, active_action: null })).toBe(expected);
  });
});
