import type { DomainStatus } from './domain-manager.types';

export interface DomainFilter {
  userId?: string;
  search?: string;
  status?: DomainStatus;
  limit?: number;
  offset?: number;
}
