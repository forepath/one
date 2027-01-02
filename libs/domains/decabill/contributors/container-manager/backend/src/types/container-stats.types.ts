import type { ContainerManagerStatsHistoryPointDto } from '../dto/container-manager.dto';

export type ContainerStatsSamplePayload = Omit<ContainerManagerStatsHistoryPointDto, 'timestamp'> & {
  /** Container name at collection time (labels the standard metric charts; older samples have none). */
  containerName?: string;
};

export interface ContainerStatsSummaryView {
  containerCount: number;
  healthyCount: number;
  lastCollectedAt: string;
}
