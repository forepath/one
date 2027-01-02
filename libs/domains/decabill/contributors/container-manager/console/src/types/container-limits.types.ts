import type { ContainerManagerContainer } from './container-manager.types';

/** What gets limits: one container (changed live), or the services of a compose project or a stack (redeployed). */
export type ContainerLimitsTarget =
  | { kind: 'container'; subscriptionId: string; itemId: string; container: ContainerManagerContainer }
  | { kind: 'compose'; subscriptionId: string; itemId: string; name: string }
  | { kind: 'stack'; swarmId: string; stackId: string; name: string };
