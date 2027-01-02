import { ComposeDocumentError } from './compose-document-error.utils';
import { stackHints } from './compose-hints.utils';
import {
  formatComposeBytes,
  parseComposeBytes,
  readComposeLimits,
  validateLimits,
  writeComposeLimits,
} from './compose-limits.utils';
import { publishedComposePorts } from './compose-ports.utils';

const MIB = 1024 * 1024;
const NONE = { cpus: null, memoryBytes: null, pids: null };

describe('compose-limits.utils', () => {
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

  it('answers YAML that is nested too deeply with a readable error', () => {
    const deep = `services: ${'['.repeat(20_000)}`;

    expect(() => writeComposeLimits(deep, {})).toThrow(ComposeDocumentError);
    expect(() => publishedComposePorts(deep)).toThrow(ComposeDocumentError);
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
});
