import { normalizeCatalogMcpServer } from './catalog.utils';
import { createMcpServerEntry, suggestsOauth, withMcpServerType } from './mcp-server-entries.utils';

const server = (more: object) =>
  normalizeCatalogMcpServer({ name: 'x/y', title: 'Y', description: '', version: '1', status: 'active', ...more });

describe('createMcpServerEntry', () => {
  it('starts a package in the environment', () => {
    const entry = createMcpServerEntry(
      server({
        packages: [
          {
            registryType: 'npm',
            identifier: '@x/y',
            version: '1.0.0',
            transport: { type: 'stdio' },
            environmentVariables: [{ name: 'TOKEN', isSecret: true }],
          },
        ],
      }),
    );

    expect(entry).toMatchObject({ type: 'local', registry: 'x/y', secretEnv: ['TOKEN'], secretHeaders: [] });
    expect((entry?.['command'] as string[]).join(' ')).toContain('@x/y');
  });

  it('reaches a remote server by its address', () => {
    const entry = createMcpServerEntry(server({ remotes: [{ type: 'streamable-http', url: 'https://x.example' }] }));

    expect(entry).toMatchObject({ type: 'remote', url: 'https://x.example' });
    expect(entry).not.toHaveProperty('headers');
  });

  it('answers nothing without a way to start or reach the server', () => {
    expect(createMcpServerEntry(server({}))).toBeNull();
  });
});

describe('withMcpServerType', () => {
  it('leaves out what only the other type knows', () => {
    const local = { type: 'local', command: ['x'], environment: {}, cwd: '/', disabled: true };

    expect(withMcpServerType(local, 'remote')).toEqual({
      type: 'remote',
      url: '',
      disabled: true,
      secretEnv: [],
      secretHeaders: [],
    });
    expect(withMcpServerType({ type: 'remote', url: 'u', oauth: {}, secretEnv: ['A'] }, 'local')).toEqual({
      type: 'local',
      command: [],
      secretEnv: ['A'],
      secretHeaders: [],
    });
  });
});

describe('suggestsOauth', () => {
  it('looks at address and headers', () => {
    const remote = (more: object) => server({ remotes: [{ type: 'sse', url: 'https://x', ...more }] });

    expect(suggestsOauth(remote({ url: 'https://x/OAuth' }))).toBe(true);
    expect(suggestsOauth(remote({ headers: [{ name: 'A', description: 'An OAuth token' }] }))).toBe(true);
    expect(suggestsOauth(remote({}))).toBe(false);
    expect(suggestsOauth(undefined)).toBe(false);
  });
});
