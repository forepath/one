import { ISOLATION_RUNTIME_VARIABLES, MICROVM_IMAGE_DEFAULT } from '@agenstra/containers-api';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import {
  DEFAULT_AGENT_CONTAINER_PIDS_LIMIT,
  DEFAULT_AGENT_EXEC_MAX_OUTPUT_BYTES,
  DEFAULT_AGENT_EXEC_TIMEOUT_MS,
} from './container-limits.constants';

const HOUR_MS = 60 * 60 * 1000;
/** Only digits count, everything else is a mistake and not a limit. */
const wholeNumber = (raw: string | undefined): number | undefined => {
  const value = raw && /^\d+$/.test(raw) ? Number(raw) : NaN;

  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
};
const wholeNumberOr =
  (fallback: number) =>
  (raw: string | undefined): number =>
    wholeNumber(raw) ?? fallback;

/** Only from the environment of the agent manager. The deployment files and the worker images know these names. */
export const CONTAINERS_SETTINGS = defineSettings('containers', {
  defaultImage: {
    env: 'AGENT_DEFAULT_IMAGE',
    type: 'string',
    default: 'ghcr.io/forepath/agenstra-manager-worker:latest',
    description: 'Image of containers that name none.',
  },
  network: {
    env: 'AGENT_DOCKER_NETWORK',
    type: 'string',
    description: 'Docker network that the agent manager shares with the containers.',
  },
  hostGateway: {
    env: 'DOCKER_HOST_GATEWAY',
    type: 'string',
    default: '127.0.0.1',
    description: 'Address at which the agent manager reaches ports that Docker publishes on the host.',
  },
  execMaxOutputBytes: {
    env: 'AGENT_EXEC_MAX_OUTPUT_BYTES',
    type: 'integer',
    parse: wholeNumberOr(DEFAULT_AGENT_EXEC_MAX_OUTPUT_BYTES),
    description: 'How much output a command in a container may produce, in bytes (default 16 MiB).',
  },
  execTimeoutMs: {
    env: 'AGENT_EXEC_TIMEOUT_MS',
    type: 'integer',
    parse: wholeNumberOr(DEFAULT_AGENT_EXEC_TIMEOUT_MS),
    description: 'How long a command in a container may take, in milliseconds (default 15 minutes).',
  },
  noNewPrivileges: {
    env: 'AGENT_CONTAINER_NO_NEW_PRIVILEGES',
    type: 'boolean',
    default: true,
    description: 'Programs in the containers cannot gain privileges. Images whose agents need sudo switch it off.',
  },
  pidsLimit: {
    env: 'AGENT_CONTAINER_PIDS_LIMIT',
    type: 'integer',
    /** `undefined` is no limit. */
    parse: (raw): number | undefined =>
      raw === '0' ? undefined : wholeNumberOr(DEFAULT_AGENT_CONTAINER_PIDS_LIMIT)(raw),
    description: 'Processes per container (default 4096, 0 is unlimited).',
  },
  memoryBytes: {
    env: 'AGENT_CONTAINER_MEMORY_BYTES',
    type: 'integer',
    parse: wholeNumber,
    description: 'Memory per container in bytes. Unlimited when not set.',
  },
  nanoCpus: {
    env: 'AGENT_CONTAINER_NANO_CPUS',
    type: 'integer',
    parse: wholeNumber,
    description: 'Processor time per container in billionths of a core. Unlimited when not set.',
  },
  sandboxRuntime: {
    env: ISOLATION_RUNTIME_VARIABLES.sandboxed.runtime,
    type: 'string',
    description: 'Docker runtime of the sandboxed level (default runsc-systrap).',
  },
  sandboxSharedNetnsRuntime: {
    env: ISOLATION_RUNTIME_VARIABLES.sandboxed.sharedNetnsRuntime,
    type: 'string',
    description: 'The same behind an egress guard or in a network (default runsc-systrap-hostnet).',
  },
  sandboxKvmRuntime: {
    env: ISOLATION_RUNTIME_VARIABLES['sandboxed-kvm'].runtime,
    type: 'string',
    description: 'Docker runtime of the sandboxed-kvm level (default runsc-kvm).',
  },
  sandboxKvmSharedNetnsRuntime: {
    env: ISOLATION_RUNTIME_VARIABLES['sandboxed-kvm'].sharedNetnsRuntime,
    type: 'string',
    description: 'The same behind an egress guard or in a network (default runsc-kvm-hostnet).',
  },
  sandboxEnabled: {
    env: 'AGENT_ISOLATION_SANDBOX_ENABLED',
    type: 'boolean',
    default: true,
    description: 'Offers the sandboxed level.',
  },
  sandboxKvmEnabled: {
    env: 'AGENT_ISOLATION_SANDBOX_KVM_ENABLED',
    type: 'boolean',
    default: true,
    description: 'Offers the sandboxed-kvm level.',
  },
  microvmEnabled: {
    env: 'AGENT_ISOLATION_MICROVM_ENABLED',
    type: 'boolean',
    default: true,
    description: 'Offers the microvm level.',
  },
  /** Every virtual machine runs this image, whatever assistant it has. The check uses it, too. */
  microvmImage: {
    env: 'AGENT_MICROVM_IMAGE',
    type: 'string',
    default: MICROVM_IMAGE_DEFAULT,
    description: 'Image of environments that are virtual machines.',
  },
  probeImage: {
    env: 'AGENT_ISOLATION_PROBE_IMAGE',
    type: 'string',
    description: 'Image for the check of the isolation levels. Default: the image of the environments.',
  },
  /** Setting of the assistant. The check starts the same image as the environments. */
  environmentImage: {
    env: 'OPENCODE_AGENT_DOCKER_IMAGE',
    type: 'string',
    description: 'Image of the environments.',
  },
  probeSchedulerEnabled: {
    env: 'AGENT_ISOLATION_PROBE_ENABLED',
    type: 'boolean',
    default: true,
    description: 'Checks the isolation levels again from time to time, not only at the start and on demand.',
  },
  probeIntervalMs: {
    env: 'AGENT_ISOLATION_PROBE_INTERVAL_MS',
    type: 'integer',
    default: 6 * HOUR_MS,
    min: 60 * 1000,
    description: 'Time between two checks, in milliseconds (default 6 hours, at least a minute).',
  },
  probeTimeoutMs: {
    env: 'AGENT_ISOLATION_PROBE_TIMEOUT_MS',
    type: 'integer',
    default: 90 * 1000,
    min: 5_000,
    description: 'How long the check of one runtime may take, in milliseconds.',
  },
  /** A virtual machine takes much longer to start than a container, even more inside another virtual machine. */
  microvmProbeTimeoutMs: {
    env: 'AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS',
    type: 'integer',
    default: 240 * 1000,
    min: 30_000,
    description: 'How long the check of virtual machines may take, in milliseconds.',
  },
  failureThreshold: {
    env: 'AGENT_ISOLATION_FAILURE_THRESHOLD',
    type: 'integer',
    default: 3,
    min: 1,
    description: 'Failed starts in a row at one level after which the levels are checked again.',
  },
  /** Setting of the egress guard. Its workers need other runtimes, so the check covers those, too. */
  egressGuardEnabled: {
    env: 'AGENT_EGRESS_GUARD_ENABLED',
    type: 'boolean',
    default: true,
    description: 'Environments can have an egress guard.',
  },
});
