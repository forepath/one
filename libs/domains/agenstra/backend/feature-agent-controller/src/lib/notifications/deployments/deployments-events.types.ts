import type { DEPLOYMENT_EVENTS } from './deployments-events.constants';

export type DeploymentEventType = (typeof DEPLOYMENT_EVENTS)[number];
