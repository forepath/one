import type { AlertDatasetRef } from '../types/alert-manager.types';

/** Identity of a dataset, also the value in the select. */
export function datasetKey(ref: AlertDatasetRef): string {
  switch (ref.kind) {
    case 'signal':
      return `signal:${ref.signal}`;
    case 'chart':
      return `chart:${ref.sourceKey}:${ref.chartKey}:${ref.seriesKey}`;
    case 'module':
      return `module:${ref.moduleKey}:${ref.datasetKey}`;
    case 'meter':
      return `meter:${ref.meterKey}:${ref.measure}`;
  }
}
