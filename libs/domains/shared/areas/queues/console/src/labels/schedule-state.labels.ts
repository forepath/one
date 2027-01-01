import type { QueueSchedule } from '@forepath/queues-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

export function scheduleStateLabel({ isEnabled, lastRun }: QueueSchedule): FpcTableState {
  if (!isEnabled) {
    return { label: $localize`:@@queues-scheduleOff:Switched off`, tone: 'neutral', icon: 'slash-circle' };
  }

  if (!lastRun) {
    return { label: $localize`:@@queues-scheduleNever:Has not run yet`, tone: 'neutral', icon: 'dot' };
  }

  return lastRun.result === 'failed'
    ? { label: $localize`:@@queues-scheduleFailed:Last run failed`, tone: 'danger', icon: 'x-circle' }
    : { label: $localize`:@@queues-scheduleCompleted:Last run completed`, tone: 'success', icon: 'check-circle' };
}
