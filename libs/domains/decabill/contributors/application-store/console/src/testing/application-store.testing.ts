import { type SwarmStackVolume, SWARM_VOLUME_QUESTION_CODE } from '@decabill/container-manager-api';

import type {
  AppInstallation,
  AppStoreApp,
  AppStoreSwarmOverview,
  AppTemplate,
  AppEnvField,
  AppStoreRepository,
  AppStoreServiceOverview,
  AppStoreSwarmTarget,
  AppTemplatePort,
} from '../types/application-store.types';

export function app(overrides: Partial<AppStoreApp> = {}): AppStoreApp {
  return {
    repositoryId: 'repo-1',
    repositoryName: 'official',
    official: true,
    name: 'wiki',
    title: { en: 'Wiki' },
    summary: { en: 'Pages for teams' },
    categories: ['knowledge'],
    license: 'MIT',
    homepage: null,
    source: null,
    publisher: null,
    role: 'app',
    deprecated: null,
    hasIcon: false,
    latestVersion: '1.0.0',
    targets: ['server', 'swarm'],
    versions: [
      {
        version: '1.0.0',
        appVersion: '8',
        channel: 'stable',
        installable: true,
        deprecated: null,
        targets: ['server', 'swarm'],
      },
    ],
    ...overrides,
  };
}

export function template(overrides: Partial<AppTemplate> = {}): AppTemplate {
  return {
    app: app(),
    version: '1.0.0',
    appVersion: '8',
    channel: 'stable',
    installable: true,
    targets: ['server', 'swarm'],
    readme: null,
    releaseNotes: null,
    requires: { modules: [], host: [] },
    resources: null,
    compatibleOsImages: null,
    env: [],
    ports: [],
    http: [{ name: 'web', service: 'wiki', port: 80, label: null, hostname: 'required' }],
    dependencies: [],
    outputs: [],
    attachNetworks: false,
    updatesFrom: null,
    ...overrides,
  };
}

export function installation(overrides: Partial<AppInstallation> = {}): AppInstallation {
  return {
    id: 'inst-1',
    subscriptionId: null,
    itemId: null,
    target: 'swarm',
    swarm: { id: 'swarm-1', name: 'production', stackId: 'stack-1', openVolumes: 0, uncheckedServers: [] },
    repositoryId: 'repo-1',
    repositoryName: 'official',
    app: 'wiki',
    title: { en: 'Wiki' },
    version: '1.0.0',
    appVersion: '8',
    name: 'docs',
    project: 'as-docs',
    role: 'app',
    status: 'running',
    statusMessage: null,
    takedownReason: null,
    updateAvailable: null,
    runningCount: 1,
    containerCount: 1,
    bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
    values: {},
    outputs: [],
    pendingOperation: null,
    lastDeployedAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function swarmOverview(overrides: Partial<AppStoreSwarmOverview> = {}): AppStoreSwarmOverview {
  return {
    swarm: { id: 'swarm-1', name: 'production', state: 'active', started: true, sharedNetwork: 'swarm-shared' },
    installations: [],
    blocker: null,
    webEntry: { mode: 'single', servers: [], hostnames: [] },
    entryOptions: [
      { subscriptionId: 'sub-1', itemId: 'item-1', name: 'web-1', problem: null },
      { subscriptionId: 'sub-2', itemId: 'item-2', name: 'web-2', problem: 'store_missing' },
    ],
    serviceFqdn: null,
    serviceHostnameUsedBy: null,
    dnsGrants: [],
    randomHostnames: false,
    modules: { dnsManager: false, networkManager: true, interconnect: true },
    suggestedName: 'calm-otter',
    limits: { maxInstallations: 50 },
    ...overrides,
  };
}

/** With `web-1` as the entry server. */
export function withEntry(overrides: Partial<AppStoreSwarmOverview> = {}): AppStoreSwarmOverview {
  return swarmOverview({
    webEntry: {
      mode: 'single',
      servers: [
        {
          itemId: 'item-1',
          subscriptionId: 'sub-1',
          name: 'web-1',
          publicIpv4: '192.0.2.1',
          state: 'ready',
          problem: null,
          error: null,
        },
      ],
      hostnames: [],
    },
    serviceFqdn: 'web-1.example.com',
    randomHostnames: true,
    ...overrides,
  });
}

export function stackVolume(overrides: Partial<SwarmStackVolume> = {}): SwarmStackVolume {
  return {
    key: 'db',
    kind: 'volume',
    path: null,
    fromImage: false,
    perServer: false,
    services: ['db'],
    isNew: true,
    fixed: false,
    itemId: 'item-1',
    serverName: 'web-1',
    servers: ['item-1', 'item-2'],
    question: null,
    kept: [],
    ...overrides,
  };
}

export function envField(key: string, overrides: Partial<AppEnvField> = {}): AppEnvField {
  return {
    key,
    label: { en: `Label ${key}` },
    description: null,
    type: 'string',
    options: [],
    required: false,
    secret: false,
    editable: 'always',
    generated: false,
    defaultValue: null,
    derived: false,
    pattern: null,
    minLength: null,
    maxLength: null,
    when: null,
    ...overrides,
  };
}

export function templatePort(overrides: Partial<AppTemplatePort> = {}): AppTemplatePort {
  return {
    name: 'db',
    service: 'db',
    target: 5432,
    protocol: 'tcp',
    label: null,
    description: null,
    modes: ['private', 'public'],
    default: 'private',
    hostPort: null,
    count: 1,
    ...overrides,
  };
}

export function repository(overrides: Partial<AppStoreRepository> = {}): AppStoreRepository {
  return {
    id: 'repo-2',
    name: 'acme',
    url: 'https://git.example.com/templates.git',
    ref: 'main',
    publicKeys: 'KEY',
    keysFromSettings: false,
    trusted: false,
    isDefault: false,
    enabled: true,
    publicListing: false,
    publicApps: null,
    appNames: ['wiki', 'agent'],
    status: 'ok',
    error: null,
    resolvedCommit: '0123456789abcdef',
    keyFingerprint: null,
    transport: null,
    generatedAt: null,
    lastAttemptAt: null,
    lastSuccessAt: null,
    apps: 2,
    versions: 3,
    installable: 2,
    ...overrides,
  };
}

export const SWARM_TARGET: AppStoreSwarmTarget = {
  swarmId: 'swarm-1',
  name: 'production',
  state: 'planned',
  available: true,
  blocker: null,
  compatible: true,
  webEntry: false,
};
export const SERVER_TARGET = {
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  label: 'web-1',
  osImage: null,
  compatible: true,
  modules: { dnsManager: false, networkManager: false, interconnect: false },
};
export const SERVER_OVERVIEW: AppStoreServiceOverview = {
  installations: [],
  modules: SERVER_TARGET.modules,
  serviceFqdn: 'web-1.example.com',
  serviceHostnameUsedBy: null,
  dnsGrants: [],
  randomHostnames: false,
  limits: { maxInstallations: 5 },
};
/** The API asks about a volume. */
export const QUESTION = {
  error: { code: SWARM_VOLUME_QUESTION_CODE, volumes: [stackVolume({ question: 'renamed' })] },
};
export const PREVIEW = {
  name: 'docs',
  project: 'docs',
  composeYaml: 'services: {}',
  env: 'A=b',
  origin: 'x',
  warnings: ['n'],
};
export const SERVER_NAMES = [
  { itemId: 'item-1', name: 'web-1' },
  { itemId: 'item-2', name: 'web-2' },
];
