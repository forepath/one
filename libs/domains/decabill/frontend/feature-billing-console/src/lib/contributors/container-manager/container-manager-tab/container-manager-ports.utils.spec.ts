import { containerPortsText } from './container-manager-ports.utils';

describe('containerPortsText', () => {
  const range = (ip: string) =>
    Array.from({ length: 100 }, (_, index) => ({
      privatePort: 10000 + index,
      publicPort: 10000 + index,
      type: 'udp',
      ip,
    }));

  it('shows consecutive ports as one range, IPv4 and IPv6 once', () => {
    expect(
      containerPortsText([
        ...range('0.0.0.0'),
        ...range('::'),
        { privatePort: 80, publicPort: 8080, type: 'tcp', ip: '0.0.0.0' },
        { privatePort: 5060, publicPort: 5060, type: 'udp', ip: '10.0.0.2' },
        { privatePort: 5060, publicPort: 5060, type: 'tcp', ip: '10.0.0.2' },
      ]),
    ).toBe('8080 → 80/tcp, 10.0.0.2:5060 → 5060/tcp, 10.0.0.2:5060 → 5060/udp, 10000-10099 → 10000-10099/udp');
  });

  it('keeps ports apart that are not consecutive on the server', () => {
    expect(
      containerPortsText([
        { privatePort: 80, publicPort: 8080, type: 'tcp', ip: null },
        { privatePort: 81, publicPort: 9090, type: 'tcp', ip: null },
        { privatePort: 90, publicPort: null, type: 'tcp', ip: null },
        { privatePort: 91, publicPort: null, type: 'tcp', ip: null },
      ]),
    ).toBe('8080 → 80/tcp, 9090 → 81/tcp, 90-91/tcp');
    expect(containerPortsText([])).toBeNull();
  });
});
