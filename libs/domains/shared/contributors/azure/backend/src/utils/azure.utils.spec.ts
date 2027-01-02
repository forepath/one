import { AZURE_TEST_ID, azureSku } from '../testing/azure.testing';
import type { AzurePrice } from '../types/azure.types';

import {
  allows,
  architectureOf,
  capability,
  diskTier,
  imageReference,
  isOrderable,
  operationPath,
  parseServerId,
  powerStateOf,
  requireSecurityGroup,
  toRegionPrices,
} from './azure.utils';

describe('operationPath', () => {
  it('splits an address of the management API', () => {
    expect(operationPath('https://management.azure.com/operations/1?api-version=1&t=a%20b')).toEqual({
      path: '/operations/1',
      params: { 'api-version': '1', t: 'a b' },
    });
  });

  it.each([undefined, '', 'no address', ['https://management.azure.com/x']])('knows none in %j', (header) => {
    expect(operationPath(header)).toBeNull();
  });

  it.each(['https://evil.example/x', 'http://management.azure.com/x', 'https://management.azure.com.evil.example/x'])(
    'refuses %s',
    (header) => {
      expect(() => operationPath(header)).toThrow('unexpected operation address');
    },
  );
});

describe('sizes', () => {
  it('reads capabilities', () => {
    expect(capability(azureSku('a'), 'vCPUs')).toBe('2');
    expect(capability({}, 'vCPUs')).toBeUndefined();
  });

  it('maps the architecture', () => {
    expect(architectureOf(azureSku('a'))).toBe('x86');
    expect(architectureOf(azureSku('a', {}, 'Arm64'))).toBe('arm');
    expect(architectureOf(azureSku('a', {}, 'Other'))).toBeUndefined();
  });

  it('is only blocked by restrictions of the whole region', () => {
    expect(isOrderable(azureSku('a'))).toBe(true);
    expect(isOrderable(azureSku('a', { restrictions: [{ type: 'Zone' }] }))).toBe(true);
    expect(isOrderable(azureSku('a', { restrictions: [{ type: 'Zone' }, { type: 'Location' }] }))).toBe(false);
  });
});

describe('powerStateOf', () => {
  it('finds the power state between the others', () => {
    const statuses = [{ code: 'ProvisioningState/succeeded' }, {}, { code: 'PowerState/Running' }];

    expect(powerStateOf({ properties: { instanceView: { statuses } } })).toBe('running');
    expect(powerStateOf({})).toBe('');
  });
});

describe('diskTier', () => {
  it.each([
    [10, 'E4'],
    [32, 'E4'],
    [33, 'E6'],
    [4096, 'E50'],
    [9999, 'E50'],
  ])('bills %i GB as %s', (size, tier) => {
    expect(diskTier(size)).toBe(tier);
  });
});

describe('allows', () => {
  const action = 'Microsoft.Compute/virtualMachines/write';

  it.each([
    [{ actions: ['*'] }, true],
    [{ actions: ['microsoft.compute/*'] }, true],
    [{ actions: [action] }, true],
    [{ actions: ['*/read'] }, false],
    [{ actions: ['MicrosoftxCompute/*'] }, false],
    [{ actions: ['*'], notActions: ['Microsoft.Compute/*/write'] }, false],
    [{}, false],
  ])('checks %j', (role, expected) => {
    expect(allows(role, action)).toBe(expected);
  });
});

describe('imageReference', () => {
  const generations = (value: string) => azureSku('a', { capabilities: [{ name: 'HyperVGenerations', value }] });

  it('chooses the variant for processor and generation', () => {
    expect(imageReference('debian-13', generations('V1,V2'))).toEqual({
      publisher: 'Debian',
      offer: 'debian-13',
      sku: '13-gen2',
      version: 'latest',
    });
    expect(imageReference('debian-13', generations('V1')).sku).toBe('13');
    expect(imageReference('debian-13', {}).sku).toBe('13');
    expect(imageReference('ubuntu-24.04', azureSku('a', {}, 'Arm64')).sku).toBe('server-arm64');
  });

  it('refuses unknown images', () => {
    expect(() => imageReference('windows-11', azureSku('a'))).toThrow('no such image');
  });
});

describe('requireSecurityGroup', () => {
  const groupOf = (subscription: string) =>
    `/subscriptions/${subscription}/resourceGroups/a/providers/Microsoft.Network/networkSecurityGroups/b`;

  it('only accepts groups of the own subscription', () => {
    expect(requireSecurityGroup(groupOf(AZURE_TEST_ID), AZURE_TEST_ID)).toBe(groupOf(AZURE_TEST_ID));
    expect(() => requireSecurityGroup(groupOf('99999999-2222-3333-4444-555555555555'), AZURE_TEST_ID)).toThrow(
      'another subscription',
    );
    expect(() => requireSecurityGroup('b', AZURE_TEST_ID)).toThrow('Invalid network security group');
  });
});

describe('parseServerId', () => {
  it('builds the paths of group and machine', () => {
    expect(parseServerId('srv-web-0123456789:web', '/subscriptions/s')).toEqual({
      groupPath: '/subscriptions/s/resourcegroups/srv-web-0123456789',
      vmPath: '/subscriptions/s/resourcegroups/srv-web-0123456789/providers/Microsoft.Compute/virtualMachines/web',
      vmName: 'web',
    });
  });

  it.each(['', 'production:web', 'srv-web', 'srv-a/../b:web'])('refuses "%s"', (serverId) => {
    expect(() => parseServerId(serverId, '/subscriptions/s')).toThrow('Invalid server id');
  });
});

describe('toRegionPrices', () => {
  const machine = (extra: AzurePrice = {}): AzurePrice => ({
    armSkuName: 'Standard_B2s',
    skuName: 'B2s',
    meterName: 'B2s',
    productName: 'Virtual Machines BS Series',
    unitOfMeasure: '1 Hour',
    retailPrice: 0.04,
    ...extra,
  });

  it('takes the last price of a size and leaves other offers out', () => {
    const { sizes } = toRegionPrices(
      [
        machine(),
        machine({ retailPrice: 0.05 }),
        machine({ retailPrice: 1, skuName: 'B2s Spot' }),
        machine({ retailPrice: 1, meterName: 'B2s Low Priority' }),
        machine({ retailPrice: 1, productName: 'Virtual Machines BS Series Windows' }),
        machine({ retailPrice: 1, productName: 'BS Series Cloud Services' }),
        machine({ retailPrice: 1, unitOfMeasure: '1 Month' }),
      ],
      [],
      [],
    );

    expect(sizes).toEqual({ Standard_B2s: 0.05 });
  });

  it('reads disks by tier and the price of the address', () => {
    expect(
      toRegionPrices(
        [],
        [
          { meterName: 'E6 LRS Disk', retailPrice: 4 },
          { meterName: 'E6 ZRS Disk', retailPrice: 6 },
          { meterName: 'E6 LRS Disk Mount', retailPrice: 1 },
        ],
        [{ meterName: 'Standard IPv4 Static Public IP', retailPrice: 0.004 }],
      ),
    ).toEqual({ sizes: {}, disks: { E6: 4 }, address: 0.004 });
    expect(toRegionPrices([], [], []).address).toBeNull();
  });
});
