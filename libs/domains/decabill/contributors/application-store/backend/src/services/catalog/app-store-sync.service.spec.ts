import { createHash, generateKeyPairSync, sign } from 'node:crypto';

import { stringify } from 'yaml';

import type { AppStoreRepositoryEntity } from '../../entities/app-store-repository.entity';

import { AppStoreSyncService } from './app-store-sync.service';

const sha = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
const MANIFEST = `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: valkey
version: 1.0.0
appVersion: "9.0.6"
env:
  - { key: VALKEY_PASSWORD, secret: true, generate: { length: 32 } }
ports:
  - { name: valkey, service: valkey, target: 6379, hostPort: 6379 }
`;
const COMPOSE = `services:
  valkey:
    image: valkey/valkey:9.0.6-alpine
    command: ["valkey-server", "--requirepass", "\${VALKEY_PASSWORD}"]
`;
const BAD_COMPOSE = `services:
  valkey:
    image: valkey/valkey:latest
    privileged: true
`;

function repository(files: Record<string, string>, options: { generatedAt?: string; versions?: string[] } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const versions = options.versions ?? ['1.0.0'];
  const index = {
    apiVersion: 'apps.decabill.io/v1',
    kind: 'RepositoryIndex',
    repository: { name: 'official', title: 'Official' },
    generatedAt: options.generatedAt ?? '2026-12-23T10:00:00Z',
    apps: [
      {
        name: 'valkey',
        title: 'Valkey',
        summary: 'Key-value store',
        license: 'BSD-3-Clause',
        versions: versions.map((version) => ({
          version,
          appVersion: '9.0.6',
          files: {
            'manifest.yaml': sha(files[`apps/valkey/${version}/manifest.yaml`] ?? ''),
            'compose.yaml': sha(files[`apps/valkey/${version}/compose.yaml`] ?? ''),
            ...(files[`apps/valkey/${version}/compose.swarm.yaml`]
              ? { 'compose.swarm.yaml': sha(files[`apps/valkey/${version}/compose.swarm.yaml`]) }
              : {}),
          },
        })),
      },
    ],
    takedowns: [],
  };
  const indexText = stringify(index);
  const all = new Map<string, Buffer>(Object.entries(files).map(([path, text]) => [path, Buffer.from(text)]));

  all.set('index.yaml', Buffer.from(indexText));
  all.set('index.yaml.sig', Buffer.from(sign(null, Buffer.from(indexText), privateKey).toString('base64')));

  return { files: all, pem: publicKey.export({ type: 'spki', format: 'pem' }).toString(), indexText };
}

describe('AppStoreSyncService', () => {
  let row: AppStoreRepositoryEntity;
  let repositories: Record<string, jest.Mock>;
  let versions: Record<string, jest.Mock>;
  let git: { fetch: jest.Mock };
  let events: Record<string, jest.Mock>;
  let service: AppStoreSyncService;
  const setup = (fixture: ReturnType<typeof repository>, overrides: Partial<AppStoreRepositoryEntity> = {}) => {
    row = {
      id: 'repo-1',
      name: 'acme',
      url: 'https://git.example.com/acme/apps.git',
      ref: 'main',
      publicKeys: fixture.pem,
      trusted: false,
      isDefault: false,
      enabled: true,
      status: 'pending',
      error: null,
      sourceHash: null,
      index: null,
      indexDigest: null,
      generatedAt: null,
      resolvedCommit: null,
      keyFingerprint: null,
      transport: null,
      lastAttemptAt: null,
      lastSuccessAt: null,
      ...overrides,
    } as AppStoreRepositoryEntity;
    repositories = {
      findById: jest.fn(async () => row),
      save: jest.fn(async (entity) => entity),
      listAll: jest.fn(async () => [row]),
      findDefault: jest.fn(async () => null),
      findByName: jest.fn(async () => null),
      create: jest.fn(async (data) => data),
    };
    versions = { replaceAll: jest.fn() };
    git = { fetch: jest.fn(async () => ({ files: fixture.files, commit: 'a'.repeat(40), transport: 'https' })) };
    events = { repositorySynced: jest.fn(), repositorySyncFailed: jest.fn(), installationTakenDown: jest.fn() };
    service = new AppStoreSyncService(
      repositories as never,
      versions as never,
      { listAll: jest.fn(async () => []), updateStatus: jest.fn() } as never,
      git as never,
      events as never,
    );
  };

  it('verifies, parses and lints a signed repository', async () => {
    setup(
      repository({
        'apps/valkey/1.0.0/manifest.yaml': MANIFEST,
        'apps/valkey/1.0.0/compose.yaml': COMPOSE,
      }),
    );

    const result = await service.sync('repo-1');

    expect(result).toEqual(expect.objectContaining({ status: 'ok', apps: 1, versions: 1, installable: 1 }));
    expect(versions['replaceAll']).toHaveBeenCalledWith('repo-1', [
      expect.objectContaining({ app: 'valkey', version: '1.0.0', installable: true, composeYaml: COMPOSE }),
    ]);
    expect(row.status).toBe('ok');
    expect(row.resolvedCommit).toBe('a'.repeat(40));
    expect(row.keyFingerprint).toMatch(/^[a-f0-9]{64}$/);
  });

  it('marks versions that fail the policy check as not installable', async () => {
    setup(
      repository({
        'apps/valkey/1.0.0/manifest.yaml': MANIFEST,
        'apps/valkey/1.0.0/compose.yaml': BAD_COMPOSE,
      }),
    );

    expect((await service.sync('repo-1')).installable).toBe(0);
    expect(versions['replaceAll'].mock.calls[0][1][0].lint).toEqual(
      expect.arrayContaining([expect.objectContaining({ rule: 'privileged' })]),
    );
  });

  it('keeps and checks the compose file for swarms', async () => {
    const sync = async (swarm: string) => {
      setup(
        repository({
          'apps/valkey/1.0.0/manifest.yaml': `${MANIFEST}targets: [server, swarm]\n`,
          'apps/valkey/1.0.0/compose.yaml': COMPOSE,
          'apps/valkey/1.0.0/compose.swarm.yaml': swarm,
        }),
      );
      await service.sync('repo-1');

      return versions['replaceAll'].mock.calls[0][1][0];
    };
    const swarm = COMPOSE.replace('9.0.6-alpine', '9.0.6');

    await expect(sync(swarm)).resolves.toMatchObject({
      installable: true,
      composeYaml: COMPOSE,
      composeSwarmYaml: swarm,
    });
    await expect(sync(`${swarm}    network_mode: host\n`)).resolves.toMatchObject({ installable: false });
  });

  it('refuses an index signed with another key, keeping the cache', async () => {
    const fixture = repository({
      'apps/valkey/1.0.0/manifest.yaml': MANIFEST,
      'apps/valkey/1.0.0/compose.yaml': COMPOSE,
    });

    setup(fixture, { publicKeys: repository({}).pem, index: { cached: true } as never });

    const result = await service.sync('repo-1');

    expect(result.status).toBe('error');
    expect(result.error).toContain('signature');
    expect(versions['replaceAll']).not.toHaveBeenCalled();
    expect(row.index).toEqual({ cached: true });
  });

  it('reports a repository that stays broken only once', async () => {
    const fixture = repository({
      'apps/valkey/1.0.0/manifest.yaml': MANIFEST,
      'apps/valkey/1.0.0/compose.yaml': COMPOSE,
    });

    setup(fixture, { publicKeys: repository({}).pem });

    await service.sync('repo-1');
    await service.sync('repo-1');

    expect(row.status).toBe('error');
    expect(events['repositorySyncFailed']).toHaveBeenCalledTimes(1);
  });

  it('drops the cached templates when their signing key is no longer trusted', async () => {
    const fixture = repository({
      'apps/valkey/1.0.0/manifest.yaml': MANIFEST,
      'apps/valkey/1.0.0/compose.yaml': COMPOSE,
    });

    setup(fixture, { publicKeys: '', keyFingerprint: 'f'.repeat(64), index: { cached: true } as never });

    const result = await service.sync('repo-1');

    expect(result.status).toBe('untrusted');
    expect(versions['replaceAll']).toHaveBeenCalledWith('repo-1', []);
    expect(row.index).toBeNull();
    expect(row.keyFingerprint).toBeNull();
  });

  it('refuses files that do not match the signed index', async () => {
    const fixture = repository({
      'apps/valkey/1.0.0/manifest.yaml': MANIFEST,
      'apps/valkey/1.0.0/compose.yaml': COMPOSE,
    });

    fixture.files.set('apps/valkey/1.0.0/compose.yaml', Buffer.from(BAD_COMPOSE));
    setup(fixture);

    const result = await service.sync('repo-1');

    expect(result.status).toBe('error');
    expect(result.error).toContain('does not match the index');
    expect(versions['replaceAll']).not.toHaveBeenCalled();
  });

  it('refuses an older index of the same source (rollback protection)', async () => {
    const fixture = repository(
      { 'apps/valkey/1.0.0/manifest.yaml': MANIFEST, 'apps/valkey/1.0.0/compose.yaml': COMPOSE },
      { generatedAt: '2026-01-01T00:00:00Z' },
    );

    setup(fixture);
    // Same source as now, but a newer index was verified before.
    row.sourceHash = createHash('sha256').update(`${row.url}\n${row.ref}\n${row.publicKeys}`).digest('hex');
    row.generatedAt = new Date('2026-06-01T00:00:00Z');

    const result = await service.sync('repo-1');

    expect(result.status).toBe('error');
    expect(result.error).toContain('rollback');
  });

  it('does not fetch repositories without a trusted key', async () => {
    setup(repository({}), { publicKeys: '' });

    expect((await service.sync('repo-1')).status).toBe('untrusted');
    expect(git.fetch).not.toHaveBeenCalled();
  });

  describe('public list of the default repository', () => {
    const variable = 'BILLING_APP_STORE_REPOSITORY_URL';
    const before = process.env[variable];

    afterEach(() => {
      if (before === undefined) delete process.env[variable];
      else process.env[variable] = before;
    });

    it('lists the official repository, not one with another URL', async () => {
      setup(repository({}));
      delete process.env[variable];
      expect((await service.ensureDefaultRepository()).publicListing).toBe(true);

      process.env[variable] = 'https://git.example.com/private.git';
      expect((await service.ensureDefaultRepository()).publicListing).toBe(false);
    });

    it('stops listing when the URL changes to another source and keeps the choice of the admin otherwise', async () => {
      setup(repository({}), {
        isDefault: true,
        publicListing: false,
        url: 'https://github.com/forepath/application-templates.git',
        ref: 'old',
      });
      repositories['findDefault'].mockImplementation(async () => row);
      delete process.env[variable];
      expect((await service.ensureDefaultRepository()).publicListing).toBe(false);

      row.publicListing = true;
      process.env[variable] = 'https://git.example.com/private.git';
      expect((await service.ensureDefaultRepository()).publicListing).toBe(false);
    });
  });
});
