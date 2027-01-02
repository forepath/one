import { countPorts, firstSharedPort, publishedComposePorts } from './compose-ports.utils';
import { TooManyPortsError } from './too-many-ports-error.utils';

function elapsed(work: () => unknown): number {
  const start = performance.now();

  work();

  return performance.now() - start;
}

describe('compose-ports.utils', () => {
  it('finds published ports', () => {
    expect(
      publishedComposePorts(`services:
  web:
    ports: ["80:80", "127.0.0.1:8443:443/tcp", "53:53/udp", "9000-9001:9000-9001", "\${P}:1", "3000", { target: 1, published: 7000, protocol: udp }]
`).map((range) => `${range.from}-${range.to}/${range.protocol}`),
    ).toEqual(['80-80/tcp', '8443-8443/tcp', '9000-9001/tcp', '53-53/udp', '7000-7000/udp']);
  });

  it('compares ranges as ranges', () => {
    const ranges = publishedComposePorts(
      'services: { a: { ports: ["100-200:100-200", "150-250:1-101", "251:1", "300-310:1-11/udp"] } }',
    );

    expect(ranges).toEqual([
      { protocol: 'tcp', from: 100, to: 251 },
      { protocol: 'udp', from: 300, to: 310 },
    ]);
    expect(countPorts(ranges)).toBe(163);
    expect(firstSharedPort(ranges, { protocol: 'tcp', from: 1, to: 65535 })).toEqual({ protocol: 'tcp', port: 100 });
    expect(firstSharedPort(ranges, { from: 305, to: 400 })).toEqual({ protocol: 'udp', port: 305 });
    expect(firstSharedPort(ranges, { protocol: 'udp', from: 100, to: 299 })).toBeNull();
    expect(firstSharedPort(ranges, { protocol: 'tcp', from: 252, to: 400 })).toBeNull();
    expect(firstSharedPort([], { from: 1, to: 65535 })).toBeNull();
  });

  it('stops at the limit instead of expanding huge ranges', () => {
    const ports = Array.from({ length: 1000 }, () => '"1-65535:1-65535"').join(', ');
    const file = `services: { a: { ports: [${ports}] } }`;

    expect(() => publishedComposePorts(file, 500)).toThrow(TooManyPortsError);
    expect(publishedComposePorts('services: { a: { ports: ["1-500:1-500"] } }', 500)).toHaveLength(1);
    expect(() => publishedComposePorts('services: { a: { ports: ["1-501:1-501"] } }', 500)).toThrow(TooManyPortsError);

    const ranges = publishedComposePorts(file);

    expect(ranges).toEqual([{ protocol: 'tcp', from: 1, to: 65535 }]);
    expect(
      elapsed(() => {
        for (let index = 0; index < 10_000; index += 1)
          firstSharedPort(ranges, { protocol: 'udp', from: 1, to: 65535 });
      }),
    ).toBeLessThan(200);
  });

  it('reads long port entries without delay', () => {
    const file = `services: { a: { ports: ["${'1'.repeat(65_536)}", "${'a:'.repeat(30_000)}x"] } }`;

    expect(publishedComposePorts(file)).toEqual([]);
    expect(elapsed(() => publishedComposePorts(file))).toBeLessThan(200);
  });
});
