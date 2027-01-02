import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

const DEFAULT_IMAGE = 'ghcr.io/forepath/agenstra-manager-worker:latest';
const MIN_HEALTH_TIMEOUT_MS = 5_000;
const MIN_RELOAD_TIMEOUT_MS = 5_000;
const MIN_OPERATION_WAIT_MS = 1_000;
/** Values below the minimum are mistakes, the default is used instead. */
const healthTimeoutOr =
  (fallback: number) =>
  (raw: string | undefined): number => {
    const value = Number.parseInt(raw ?? '', 10);

    return Number.isFinite(value) && value >= MIN_HEALTH_TIMEOUT_MS ? value : fallback;
  };
/** Values below the minimum are raised to it. */
const atLeast =
  (minimum: number, fallback: number) =>
  (raw: string | undefined): number => {
    const value = Number.parseInt(raw ?? '', 10);

    return Number.isFinite(value) && value > 0 ? Math.max(minimum, value) : fallback;
  };

/** Only from the environment of the agent manager. The worker images and the deployment files know these names. */
export const OPENCODE_SETTINGS = defineSettings('opencode', {
  dockerImage: {
    env: 'OPENCODE_AGENT_DOCKER_IMAGE',
    type: 'string',
    default: DEFAULT_IMAGE,
    parse: (raw) => raw || DEFAULT_IMAGE,
    description: 'Image of the containers that OpenCode runs in.',
  },
  serverUsername: {
    env: 'OPENCODE_SERVER_USERNAME',
    type: 'string',
    default: 'opencode',
    parse: (raw) => raw || 'opencode',
    description: 'User name for the server of OpenCode in the containers.',
  },
  healthTimeoutMs: {
    env: 'OPENCODE_HEALTH_TIMEOUT_MS',
    type: 'integer',
    default: '60000',
    parse: healthTimeoutOr(60_000),
    description: 'How long the server of OpenCode may take to start, in milliseconds (at least 5000).',
  },
  /** Virtual machines start a kernel and a desktop first. That takes seconds to minutes and depends on the load. */
  microvmHealthTimeoutMs: {
    env: 'OPENCODE_MICROVM_HEALTH_TIMEOUT_MS',
    type: 'integer',
    default: '600000',
    parse: healthTimeoutOr(600_000),
    description: 'The same for environments that are virtual machines.',
  },
  /** Closing the instances ends the connections to MCP servers, which usually takes moments. */
  configReloadTimeoutMs: {
    env: 'OPENCODE_CONFIG_RELOAD_TIMEOUT_MS',
    type: 'integer',
    default: '60000',
    parse: atLeast(MIN_RELOAD_TIMEOUT_MS, 60_000),
    description: 'How long OpenCode may take to close its instances after a change, before the sync goes on anyway.',
  },
  operationWaitMs: {
    env: 'OPENCODE_AGENT_OPERATION_WAIT_MS',
    type: 'integer',
    default: '60000',
    parse: atLeast(MIN_OPERATION_WAIT_MS, 60_000),
    description: 'How long the sign-in to an MCP server waits for a running sync before it is refused.',
  },
});
