import { resolveGitRepositorySetupMode } from '@agenstra/agents-api';
import { ISOLATION_RUNTIME_VARIABLES, MICROVM_IMAGE_DEFAULT } from '@agenstra/containers-api';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** Only from the environment of the agent manager. The areas `containers` and `version-control` read some of them, too. */
export const AGENTS_SETTINGS = defineSettings('agents', {
  gitRepositoryUrl: {
    env: 'GIT_REPOSITORY_URL',
    type: 'string',
    emptyCounts: true,
    description: 'Repository of new environments that name none.',
  },
  gitRepositorySetupMode: {
    env: 'GIT_REPOSITORY_SETUP_MODE',
    type: 'string',
    parse: (raw) => resolveGitRepositorySetupMode(undefined, raw),
    description: 'How the repository of new environments starts: clone (default) or empty.',
  },
  network: {
    env: 'AGENT_DOCKER_NETWORK',
    type: 'string',
    description: 'Docker network that the agent manager shares with the containers.',
  },
  microvmImage: {
    env: 'AGENT_MICROVM_IMAGE',
    type: 'string',
    default: MICROVM_IMAGE_DEFAULT,
    description: 'Image of environments that are virtual machines.',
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
});
