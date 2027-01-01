import {
  ComposeDocumentError,
  countPorts,
  firstSharedPort,
  formatComposeBytes,
  parseComposeBytes,
  parseEnvFile,
  publishedComposePorts,
  readComposeLimits,
  stackHints,
  TooManyPortsError,
  validateLimits,
  withOverlayMtu,
  writeComposeLimits,
} from './container-compose-document.utils';
import { readComposeYaml } from './container-yaml.utils';

const MIB = 1024 * 1024;
const NONE = { cpus: null, memoryBytes: null, pids: null };

function elapsed(work: () => unknown): number {
  const start = performance.now();

  work();

  return performance.now() - start;
}

describe('container-compose-document.utils', () => {
  it('reads and prints compose sizes with binary units', () => {
    expect(parseComposeBytes('512M')).toBe(512 * MIB);
    expect(parseComposeBytes('1.5gb')).toBe(1536 * MIB);
    expect(parseComposeBytes(1048576)).toBe(MIB);
    expect(parseComposeBytes('${MEM}')).toBeNull();
    expect(parseComposeBytes('0')).toBeNull();
    expect(formatComposeBytes(2048 * MIB)).toBe('2G');
    expect(formatComposeBytes(1536 * MIB)).toBe('1536M');
  });

  it('reads limits of both notations, replicas and values it cannot read', () => {
    const limits = readComposeLimits(`
services:
  web:
    deploy: { replicas: 3, resources: { limits: { cpus: "0.5", memory: 256M, pids: 100 } } }
  db:
    mem_limit: 1g
    cpus: 2
  job:
    deploy: { resources: { limits: { memory: "\${MEM}" } } }
  plain:
    image: x
    pids_limit: -1
`);

    expect(limits).toEqual([
      { service: 'web', cpus: 0.5, memoryBytes: 256 * MIB, pids: 100, replicas: 3, dynamic: false },
      { service: 'db', cpus: 2, memoryBytes: 1024 * MIB, pids: null, replicas: 1, dynamic: false },
      { service: 'job', ...NONE, replicas: 1, dynamic: true },
      { service: 'plain', ...NONE, replicas: 1, dynamic: false },
    ]);
  });

  it('writes limits, keeps comments and other settings and drops the older keys', () => {
    const source = `# my shop
services:
  web: # frontend
    image: nginx # pinned later
    mem_limit: 100m
    deploy:
      replicas: 2 # two of them
  db:
    image: postgres
`;
    const result = writeComposeLimits(source, { web: { cpus: 0.5, memoryBytes: 512 * MIB, pids: 200 } });

    expect(result).toContain('# my shop');
    expect(result).toContain('# frontend');
    expect(result).toContain('image: nginx # pinned later');
    expect(result).toContain('replicas: 2 # two of them');
    expect(result).not.toContain('mem_limit');
    expect(result).toContain('cpus: "0.5"');
    expect(result).toContain('memory: 512M');
    expect(readComposeLimits(result)[0]).toMatchObject({ cpus: 0.5, memoryBytes: 512 * MIB, pids: 200, replicas: 2 });
    expect(result.slice(result.indexOf('  db:'))).toBe('  db:\n    image: postgres\n');
  });

  it('removes limits without leaving empty blocks', () => {
    const source = 'services:\n  web:\n    image: nginx\n';
    const limited = writeComposeLimits(source, { web: { ...NONE, memoryBytes: 512 * MIB } });

    expect(writeComposeLimits(limited, { web: NONE })).toBe(source);
    expect(writeComposeLimits(source, { web: NONE })).toBe(source);

    const partial =
      'services:\n  web:\n    deploy:\n      resources:\n        reservations:\n          memory: 64M\n        limits:\n          memory: 128M\n';

    expect(writeComposeLimits(partial, { web: NONE })).toBe(
      'services:\n  web:\n    deploy:\n      resources:\n        reservations:\n          memory: 64M\n',
    );
  });

  it('keeps a merged deploy block and refuses services defined by a reference', () => {
    const merged = writeComposeLimits(
      'x-base: &base\n  deploy: { replicas: 4 }\nservices:\n  web:\n    <<: *base\n    image: a\n',
      { web: { ...NONE, pids: 10 } },
    );

    expect(readComposeLimits(merged)[0]).toMatchObject({ pids: 10, replicas: 4 });
    expect(() =>
      writeComposeLimits('x-a: &a { image: a }\nservices:\n  web: *a\n', { web: { ...NONE, pids: 10 } }),
    ).toThrow('YAML reference');
    expect(() => writeComposeLimits('services: {}\n', { web: NONE })).toThrow('has no service web');
    expect(() => writeComposeLimits('a: [', { web: NONE })).toThrow('not valid YAML');
  });

  it('checks limits', () => {
    expect(validateLimits(NONE)).toBeNull();
    expect(validateLimits({ cpus: 0.5, memoryBytes: 64 * MIB, pids: 1 })).toBeNull();
    expect(validateLimits({ ...NONE, cpus: 0 })).toContain('CPU');
    expect(validateLimits({ ...NONE, memoryBytes: 1024 })).toContain('memory');
    expect(validateLimits({ ...NONE, pids: 1.5 })).toContain('process');
  });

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

  it('answers YAML that is nested too deeply with a readable error', () => {
    const deep = `services: ${'['.repeat(20_000)}`;

    expect(() => writeComposeLimits(deep, {})).toThrow(ComposeDocumentError);
    expect(() => publishedComposePorts(deep)).toThrow(ComposeDocumentError);
  });

  it('names what a swarm ignores', () => {
    expect(
      stackHints(`services:
  web: { build: ., container_name: x, volumes: ["data:/d", "nfs:/n", "/srv:/s:ro", { type: tmpfs, target: /t }] }
volumes:
  data: {}
  nfs: { driver_opts: { type: nfs } }
`),
    ).toEqual([
      { code: 'build_unsupported', service: 'web', value: 'build' },
      { code: 'ignored_option', service: 'web', value: 'container_name' },
    ]);
  });

  it('gives at most 200 hints, each once', () => {
    const many = `services:\n${Array.from({ length: 150 }, (_, i) => `  s${i}: { image: x, container_name: x, privileged: true }\n`).join('')}`;

    expect(stackHints(many)).toHaveLength(200);
  });

  it('limits services, their names and their lists', () => {
    const services = (count: number) =>
      `services:\n${Array.from({ length: count }, (_, i) => `  s${i}: { image: x }\n`).join('')}`;

    expect(readComposeLimits(services(200))).toHaveLength(200);
    expect(() => readComposeLimits(services(201))).toThrow('more than 200 services');
    expect(() => stackHints(`services: { ${'a'.repeat(129)}: { image: x } }`)).toThrow('service name is too long');
    expect(() => publishedComposePorts(`services: { a: { ports: [${'"1:1",'.repeat(1_001)}] } }`)).toThrow(
      'more than 1000 entries',
    );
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

  it.each([
    ['backslashes in an open quote', `A="${'\\'.repeat(61)}`],
    ['many backslashes', `A="${'\\'.repeat(65_535)}`],
    ['escaped quotes', `A="${'\\"'.repeat(30_000)}`],
    ['single quotes', `A='${'\\'.repeat(65_535)}`],
    ['64 KiB of spaces', `A=x${' '.repeat(65_536)}y`],
    ['spaces behind a quote', `A="x"${' '.repeat(65_536)}y`],
    ['hashes', `A=x${'#'.repeat(65_536)}`],
    ['spaces behind export', `export${' '.repeat(65_536)}A=1`],
  ])('reads a hostile .env value in linear time: %s', (_name, text) => {
    expect(elapsed(() => parseEnvFile(text))).toBeLessThan(50);
  });

  it('keeps the meaning of quotes, escapes and comments', () => {
    const value = (raw: string) => parseEnvFile(`A=${raw}`)[0]?.[1];

    expect(value('"a \\"b\\" $c" # x')).toBe('a "b" $c');
    expect(value('"a\\\\"')).toBe('a\\');
    expect(value('"\\d"')).toBe('\\d');
    expect(value("'it\\'s'")).toBe("it\\'s");
    expect(value('"open')).toBe('"open');
    expect(value('"a"b # c')).toBe('"a"b');
    expect(value('a#b')).toBe('a#b');
    expect(value('""')).toBe('');
  });

  it('reads .env files and refuses names that would break the deploy', () => {
    expect(
      parseEnvFile(`# c\nA=1\nexport B = two words # note\nC="x\\ny" # z\nD='a # b \\n'\nE=\nF=a=b\nA=2\nG\n`),
    ).toEqual([
      ['A', '2'],
      ['B', 'two words'],
      ['C', 'x\ny'],
      ['D', 'a # b \\n'],
      ['E', ''],
      ['F', 'a=b'],
    ]);
    expect(() => parseEnvFile('1A=2')).toThrow('Invalid variable name');
    expect(() => parseEnvFile('PATH=/x')).toThrow('cannot be set');
    expect(() => parseEnvFile('DOCKER_HOST=x')).toThrow('cannot be set');
    expect(() => parseEnvFile('_dcb_file=x')).toThrow('cannot be set');
  });
});
