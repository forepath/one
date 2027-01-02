export const LIVE_MODULE_OPTIONS = Symbol('LIVE_MODULE_OPTIONS');

export const LIVE_NAMESPACE = 'socket/live';
/** The console sends the complete list of what the open page shows. */
export const LIVE_WATCH_MESSAGE = 'watch';
export const LIVE_CHANGED_EVENT = 'changed';

/** Changes within this time travel together. */
export const LIVE_COLLECT_MS = 200;
/** Keeps a message on the bus small, also after a change of thousands of entries. */
export const LIVE_MAX_CHANGES_PER_MESSAGE = 200;
/** With more changed entries of an area at once, the console only learns that the area has changed. */
export const LIVE_MAX_ENTRIES_PER_AREA = 50;
export const LIVE_MAX_WATCHES = 100;
