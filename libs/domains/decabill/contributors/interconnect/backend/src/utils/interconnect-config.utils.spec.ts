import { interconnectRow } from '../testing/interconnect-rows.testing';

import {
  findInterconnectRow,
  resolveInterconnectConfig,
  strictestInterconnectAccess,
} from './interconnect-config.utils';

describe('interconnect-config.utils', () => {
  it('finds the active add-on of a subscription', () => {
    const row = interconnectRow() as never;

    expect(findInterconnectRow([row])).toBe(row);
    expect(findInterconnectRow([{ ...(row as object), status: 'canceled' } as never])).toBeUndefined();
  });

  it('lets customers write and keeps the tooling, unless the add-on says otherwise', () => {
    expect(resolveInterconnectConfig(null)).toEqual({ customerAccess: 'write', uninstallOnDeactivation: false });
    expect(
      resolveInterconnectConfig({
        INTERCONNECT_CUSTOMER_ACCESS: ' Read ',
        INTERCONNECT_UNINSTALL_ON_DEACTIVATION: 'yes',
      }),
    ).toEqual({ customerAccess: 'read', uninstallOnDeactivation: true });
  });

  it('takes the strictest access of several add-ons', () => {
    expect(strictestInterconnectAccess([null, { INTERCONNECT_CUSTOMER_ACCESS: 'read' }])).toBe('read');
    expect(strictestInterconnectAccess([null, {}])).toBe('write');
  });
});
