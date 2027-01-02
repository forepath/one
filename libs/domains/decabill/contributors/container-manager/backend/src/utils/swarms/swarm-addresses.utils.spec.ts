import { chooseAddressPool, ipv4Overlap } from './swarm-addresses.utils';

describe('swarm-addresses.utils', () => {
  it('chooses an address pool nobody uses', () => {
    expect(chooseAddressPool(['10.200.0.0/16'])).toBe('10.210.0.0/16');
    expect(chooseAddressPool(['10.210.3.4', '10.211.0.0/16'])).toBe('10.212.0.0/16');
    expect(chooseAddressPool(['10.0.0.0/8', '172.31.9.0/24'])).toBe('172.30.0.0/16');
    expect(chooseAddressPool(['0.0.0.0/0'])).toBeNull();
    expect(ipv4Overlap('nonsense', '10.0.0.0/8')).toBe(false);
  });
});
