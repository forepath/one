import { LiveRegistry } from './live-registry.service';
import type { LiveAccess, LiveDefinition } from './live.types';

describe('LiveRegistry', () => {
  const access = {} as LiveAccess;
  const invoices = { area: 'invoices' } as LiveDefinition;

  it('finds an area with its read rule, also if several modules name it', () => {
    const registry = new LiveRegistry();

    registry.register(invoices, access);
    registry.register(invoices, access);

    expect(registry.find('invoices')).toEqual({ definition: invoices, access });
    expect(registry.find('offers')).toBeUndefined();
    expect(registry.definitions()).toEqual([invoices]);
  });

  it('refuses two different areas with the same name', () => {
    const registry = new LiveRegistry();

    registry.register(invoices, access);
    expect(() => registry.register({ ...invoices }, access)).toThrow('declared twice');
  });
});
