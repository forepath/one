import { withOverlayMtu } from './compose-networks.utils';
import { readComposeYaml } from './compose-yaml.utils';

function elapsed(work: () => unknown): number {
  const start = performance.now();

  work();

  return performance.now() - start;
}

describe('compose-networks.utils', () => {
  it('gives overlay networks of a stack the MTU, also the implicit default one', () => {
    const result = withOverlayMtu(
      `services:
  web: { image: a, networks: [front, shared] }
  db: { image: b }
networks:
  front:
    attachable: true
  shared: { external: true }
  own: { driver: bridge }
  set: { driver_opts: { com.docker.network.driver.mtu: "1200" } }
`,
      1370,
    );
    const mtu = (block: string) => new RegExp(`${block}:[\\s\\S]*?mtu: "(\\d+)"`).exec(result)?.[1];

    expect(mtu('\\n  front')).toBe('1370');
    expect(mtu('\\n  default')).toBe('1370');
    expect(result).toContain('attachable: true');
    expect(result).toContain('mtu: "1200"');
    expect(result.match(/1370/g)).toHaveLength(2);
    expect(
      withOverlayMtu('services: { a: { networks: [x] } }\nnetworks: { x: { external: true } }\n', 1370),
    ).not.toContain('1370');
  });

  it('adds the MTU to thousands of networks in linear time and keeps references', () => {
    const networks = Array.from({ length: 5_000 }, (_, i) => `  n${i}:\n`).join('');
    let result = '';

    expect(
      elapsed(() => (result = withOverlayMtu(`services: { a: { image: x } }\nnetworks:\n${networks}`, 1370))),
    ).toBeLessThan(3_000);
    expect(result.match(/driver\.mtu/g)).toHaveLength(5_001);

    const shared = withOverlayMtu(
      'x: &n { driver: overlay }\nservices: { a: { image: x } }\nnetworks: { b: *n }\n',
      1370,
    );

    expect(readComposeYaml(shared)).toMatchObject({
      networks: { b: { driver_opts: { 'com.docker.network.driver.mtu': '1370' } }, default: { driver: 'overlay' } },
    });
    expect(
      readComposeYaml(
        withOverlayMtu(
          'services: {}\nnetworks: { a: &n { attachable: true }, b: *n, c: { <<: *n, external: true } }',
          1370,
        ),
      ),
    ).toMatchObject({
      networks: { a: { driver: 'overlay' }, b: { attachable: true, driver: 'overlay' }, c: { attachable: true } },
    });
  });
});
