import { architectureOf, distinct, onDemandPrice, parseServerId, tags } from './aws.utils';

describe('architectureOf', () => {
  it.each([
    [['i386', 'x86_64'], 'x86'],
    [['arm64'], 'arm'],
    [['arm64_mac'], undefined],
    [undefined, undefined],
  ])('maps %j to %s', (supported, expected) => {
    expect(architectureOf({ ProcessorInfo: { SupportedArchitectures: supported as never } })).toBe(expected);
  });

  it('knows nothing about a type without processor', () => {
    expect(architectureOf({})).toBeUndefined();
  });
});

describe('distinct', () => {
  it('joins lists without gaps and repetitions', () => {
    expect(distinct(['a', undefined, 'b'], undefined, ['b', '', 'c'])).toEqual(['a', 'b', 'c']);
    expect(distinct()).toEqual([]);
  });
});

describe('parseServerId', () => {
  it('reads region, instance and tag', () => {
    expect(parseServerId('eu-central-1:i-0123456789abcdef0:0123456789')).toEqual({
      region: 'eu-central-1',
      instanceId: 'i-0123456789abcdef0',
      token: '0123456789',
    });
  });

  it.each(['', 'i-0123456789abcdef0', 'evil.example/:i-0123456789abcdef0:0123456789', 'eu-central-1:i-01234567:x'])(
    'refuses "%s"',
    (serverId) => {
      expect(() => parseServerId(serverId)).toThrow('Invalid server id');
    },
  );
});

describe('tags', () => {
  it('marks a resource with its name and its server', () => {
    expect(tags('volume', 'web', '0123456789', { extra: '1' })).toEqual([
      {
        ResourceType: 'volume',
        Tags: [
          { Key: 'Name', Value: 'web' },
          { Key: 'cloud-server', Value: '0123456789' },
          { Key: 'extra', Value: '1' },
        ],
      },
    ]);
  });
});

describe('onDemandPrice', () => {
  const item = (...dimensions: Array<{ unit?: string; pricePerUnit?: Record<string, string> }>) => ({
    terms: { OnDemand: { a: { priceDimensions: Object.fromEntries(dimensions.entries()) } } },
  });

  it('takes the price of the unit', () => {
    expect(
      onDemandPrice(
        item({ unit: 'Quantity', pricePerUnit: { USD: '9' } }, { unit: 'Hrs', pricePerUnit: { USD: '0.1' } }),
        'Hrs',
      ),
    ).toBe(0.1);
  });

  it('knows no price without terms, in another currency or with text', () => {
    expect(onDemandPrice({}, 'Hrs')).toBeNull();
    expect(onDemandPrice(item({ unit: 'Hrs', pricePerUnit: { CNY: '1' } }), 'Hrs')).toBeNull();
    expect(onDemandPrice(item({ unit: 'Hrs', pricePerUnit: { USD: 'free' } }), 'Hrs')).toBeNull();
  });
});
