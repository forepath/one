import type { AgentLifecycleStep } from '../types/agent-lifecycle.types';

/**
 * Which areas take part in a step, in the order in which they are called. The agent manager does not start when one of
 * them is missing, or when one takes part that is not in the list. That is part of the protection: without the egress
 * guard no container may run.
 */
export const AGENT_LIFECYCLE_ORDER: Readonly<Record<AgentLifecycleStep, readonly string[]>> = {
  planCreation: ['version-control', 'virtual-desktop'],
  prepareContainer: ['egress'],
  created: ['chat', 'files'],
  beforeStart: ['egress'],
  beforeRestart: ['egress'],
  afterStop: ['egress'],
  beforeRemove: ['files'],
  containerRemoved: ['egress'],
  listSidecars: ['egress'],
  describeAll: ['chat'],
  describe: ['chat', 'egress'],
  applyPolicy: ['chat', 'egress'],
  configurationApplied: ['chat', 'graphs'],
  restoreCredentials: ['version-control'],
  reattach: ['files'],
};
