import type { QueueJobState } from '@forepath/queues-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

export const JOB_STATES: readonly QueueJobState[] = ['failed', 'active', 'waiting', 'delayed', 'completed'];

export function jobStateLabel(state: QueueJobState): FpcTableState {
  switch (state) {
    case 'failed':
      return { label: $localize`:@@queues-stateFailed:Failed`, tone: 'danger', icon: 'x-circle' };
    case 'active':
      return { label: $localize`:@@queues-stateActive:Running`, tone: 'primary', icon: 'play-circle' };
    case 'waiting':
      return { label: $localize`:@@queues-stateWaiting:Waiting`, tone: 'neutral', icon: 'hourglass-split' };
    case 'delayed':
      return { label: $localize`:@@queues-stateDelayed:Delayed`, tone: 'neutral', icon: 'clock' };
    case 'completed':
      return { label: $localize`:@@queues-stateCompleted:Completed`, tone: 'success', icon: 'check-circle' };
  }
}
