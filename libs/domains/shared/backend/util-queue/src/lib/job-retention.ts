/**
 * BullMQ removes nothing on its own. The history cleanup removes finished jobs once their time is over, and always
 * keeps the last three runs of every schedule (see `JobHistoryService`).
 */
export const defaultRemoveOnComplete = false;
export const defaultRemoveOnFail = false;
