import type { ResourceLimits } from '../types/resource-limits.types';

export const NO_RESOURCE_LIMITS: Readonly<ResourceLimits> = { cpus: null, memoryBytes: null, pids: null };
