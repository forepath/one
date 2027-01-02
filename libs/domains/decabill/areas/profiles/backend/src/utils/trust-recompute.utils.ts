import { TARGETS } from '../constants/trust-recompute.constants';
import { type EventData } from '../types/trust-recompute.types';
import { type TrustRecomputeTarget } from '../types/trust-recompute.types';

export const findTrustRecomputeTarget = (type: string, data: EventData): TrustRecomputeTarget | null =>
  TARGETS[type]?.(data) ?? null;
