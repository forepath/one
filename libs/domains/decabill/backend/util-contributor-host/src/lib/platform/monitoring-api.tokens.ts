import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { NodeAgentsApi, ProvidersApi, ServiceMeasurementsApi } from './monitoring-api.types';

export const SERVICE_MEASUREMENTS = areaToken<ServiceMeasurementsApi>('decabill', 'service-measurements');
export const PROVIDERS = areaToken<ProvidersApi>('decabill', 'providers');
export const NODE_AGENTS = areaToken<NodeAgentsApi>('decabill', 'node-agents');
