import { createHash } from 'node:crypto';

import type { NewServer } from '@agenstra/provisioning-api';
import { AuthenticationType } from '@forepath/identity/backend';
import { buildGvisorInstallScript } from '@forepath/shared/backend/util-container-runtime';
import { Logger } from '@nestjs/common';

import { ProvisioningServicesFixture } from '../testing/provisioning-services.testing';

import { createHostScript } from './agent-manager-host.template';

/** Everything outside of the variables and the installation of gVisor. It runs on servers that no test can reach. */
const RECORDED_SCRIPT = '464d116174424a43bf4bbd3f28570bbbc5f330b8ea002e03827b3b8913392b31';
const HEADER = '      # Dynamic configuration (authentication, GIT, cursor agent)\n';
const CONTEXT = [
  'AGENT_DOCKER_NETWORK: agent-manager-network',
  'AGENT_CONTEXT_MCP_MANAGER_URL: http://agent-manager-api:3000/api',
  'AGENT_CONTEXT_TOKEN_SECRET: <random>',
];
const BASE = { providerType: 'acme', serverType: 't', name: 'server' };
const OIDC = { authenticationType: AuthenticationType.OIDC, oidcClientId: 'client', oidcClientSecret: 'hidden' };
const SIGN_INS: [string, Partial<NewServer>, string[]][] = [
  ['API key', { authenticationType: AuthenticationType.API_KEY, apiKey: 'k$"y' }, ['STATIC_API_KEY: "k$$\\"y"']],
  [
    'OIDC with the provider of the application',
    OIDC,
    [
      'AUTHENTICATION_METHOD: oidc',
      'OIDC_ISSUER: "https://idp.test/app"',
      'OIDC_TOKEN_VALIDATION: OFFLINE',
      'OIDC_AUTHORIZED_PARTIES: "client"',
    ],
  ],
  [
    'OIDC with a provider of its own',
    { ...OIDC, oidcIssuer: ' https://idp.test/own ', oidcScope: 'scope' },
    [
      'AUTHENTICATION_METHOD: oidc',
      'OIDC_ISSUER: "https://idp.test/own"',
      'OIDC_TOKEN_VALIDATION: OFFLINE',
      'OIDC_AUTHORIZED_PARTIES: "client"',
    ],
  ],
];
const REPOSITORY = {
  gitRepositoryUrl: 'https://git.test/r.git',
  gitUsername: 'user',
  gitToken: 't${HOME}',
  gitPassword: 'pass word',
  gitPrivateKey: '-----BEGIN-----\nabc\nDOCKER_COMPOSE_EOF\n-----END-----',
};
const REPOSITORY_LINES = [
  'GIT_REPOSITORY_URL: "https://git.test/r.git"',
  'GIT_USERNAME: "user"',
  'GIT_TOKEN: "t$${HOME}"',
  'GIT_PASSWORD: "pass word"',
  'GIT_PRIVATE_KEY: "-----BEGIN-----\\nabc\\nDOCKER_COMPOSE_EOF\\n-----END-----"',
];
const GIT_MODES: [string, Partial<NewServer>, string[]][] = [
  ['no repository', {}, []],
  ['clone without credentials', { gitRepositorySetupMode: 'clone' }, []],
  ['a public repository', { gitRepositoryUrl: 'https://git.test/r.git' }, REPOSITORY_LINES.slice(0, 1)],
  ['a user without an address', { gitUsername: 'user' }, REPOSITORY_LINES.slice(1, 2)],
  ['all credentials', { ...REPOSITORY, gitRepositorySetupMode: 'clone' }, REPOSITORY_LINES],
  ['an empty folder', { ...REPOSITORY, gitRepositorySetupMode: 'empty' }, ['GIT_REPOSITORY_SETUP_MODE: empty']],
];
const EXTRAS: [string, Partial<NewServer>, string[]][] = [
  ['nothing else', {}, []],
  [
    'an image and the search for context',
    { agentDefaultImage: 'registry.test/a:1', autoEnrichEnabledGlobal: 'false', autoEnrichVectorMaxCosineDistance: 0 },
    [
      'AGENT_DEFAULT_IMAGE: "registry.test/a:1"',
      'AUTO_ENRICH_ENABLED_GLOBAL: false',
      'AUTO_ENRICH_VECTOR_MAX_COSINE_DISTANCE: 0',
    ],
  ],
  ['values that do not count', { autoEnrichEnabledGlobal: 'yes', autoEnrichVectorMaxCosineDistance: 3 }, []],
];
const CASES = SIGN_INS.flatMap(([signIn, signInFields, signInLines]) =>
  GIT_MODES.flatMap(([git, gitFields, gitLines]) =>
    EXTRAS.map(([extra, extraFields, extraLines]) => ({
      name: `${signIn}, ${git}, ${extra}`,
      order: { ...BASE, ...signInFields, ...gitFields, ...extraFields } as NewServer,
      lines: [...signInLines, ...gitLines, ...extraLines, ...CONTEXT],
    })),
  ),
);

/** The script as the provider sends it to the cloud. */
async function createUserData(order: NewServer): Promise<string> {
  const { provisioning, provider } = new ProvisioningServicesFixture();

  await provisioning.provision(order, { isApiKeyAuth: true });

  return createHostScript(provider.provisionServer.mock.calls[0][0].userData ?? '');
}

describe('createSetupScript', () => {
  const before = process.env['OIDC_ISSUER'];

  beforeAll(() => {
    process.env['OIDC_ISSUER'] = 'https://idp.test/app';
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterAll(() => {
    if (before === undefined) delete process.env['OIDC_ISSUER'];
    else process.env['OIDC_ISSUER'] = before;

    jest.restoreAllMocks();
  });

  it.each(CASES)('has exactly the recorded text: $name', async ({ order, lines }) => {
    const script = (await createUserData(order)).replace(
      /(AGENT_CONTEXT_TOKEN_SECRET: )[A-Za-z0-9_-]{43}\n/,
      '$1<random>\n',
    );
    const variables = HEADER + lines.map((line) => `      ${line}\n`).join('');
    const rest = script.split(variables);

    expect(rest).toHaveLength(2);

    const [start, ...others] = rest.join('<variables>').split(buildGvisorInstallScript());

    expect(others).toHaveLength(1);
    expect(
      createHash('sha256')
        .update([start, ...others].join('<gvisor>'))
        .digest('hex'),
    ).toBe(RECORDED_SCRIPT);
  });

  it('does not hand the secret of the OIDC client to the server', async () => {
    const script = await createUserData({ ...BASE, ...OIDC } as NewServer);

    expect(script).not.toContain('hidden');
  });
});
