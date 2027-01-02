import { tryResolvePublicIp } from './update-manager-host.utils';

describe('tryResolvePublicIp', () => {
  it('returns literal addresses only', () => {
    expect(tryResolvePublicIp({ serverInfoSnapshot: { publicIp: ' 203.0.113.7 ' } })).toBe('203.0.113.7');
    expect(tryResolvePublicIp({ serverInfoSnapshot: { publicIp: '2001:db8::7' } })).toBe('2001:db8::7');
  });

  it.each([null, undefined, {}, { publicIp: 7 }, { publicIp: '' }, { publicIp: 'host' }, { publicIp: '1.2.3.4; id' }])(
    'returns null for %j',
    (serverInfoSnapshot) => {
      expect(tryResolvePublicIp({ serverInfoSnapshot })).toBeNull();
    },
  );
});
