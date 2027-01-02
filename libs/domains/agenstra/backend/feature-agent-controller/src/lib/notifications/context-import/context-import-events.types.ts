import type { IMPORT_CONFIG_EVENTS } from './context-import-events.constants';

export type ImportConfigEventType = (typeof IMPORT_CONFIG_EVENTS)[number];
