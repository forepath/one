import { InterconnectSummaryEntity } from '../entities/interconnect-summary.entity';

export type InterconnectSummaryPatch = Partial<
  Omit<InterconnectSummaryEntity, 'itemId' | 'tenantId' | 'subscriptionId' | 'updatedAt'>
>;
