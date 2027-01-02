import type { PROVISIONING_EVENTS } from '../constants/provisioning-events.constants';

export type ProvisioningEventType = (typeof PROVISIONING_EVENTS)[number];
