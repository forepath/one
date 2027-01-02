import type { QueueSummary } from '@forepath/queues-api';
import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

/** What an administrator has to know first about a queue. */
export function queueStateLabel({ workers, isLegacy, counts }: QueueSummary): FpcTableState {
  if (workers === 0 && (!isLegacy || counts.waiting > 0)) {
    return {
      label: $localize`:@@queues-queueWithoutWorker:No running worker`,
      tone: 'danger',
      icon: 'exclamation-octagon',
    };
  }

  if (isLegacy) {
    return {
      label: $localize`:@@queues-queueLegacy:Queue of the previous release, it is being emptied`,
      tone: 'neutral',
      icon: 'archive',
    };
  }

  if (counts.failed > 0) {
    return {
      label: $localize`:@@queues-queueWithFailures:Has failed jobs`,
      tone: 'warning',
      icon: 'exclamation-triangle',
    };
  }

  return { label: $localize`:@@queues-queueFine:Works`, tone: 'success', icon: 'check-circle' };
}
