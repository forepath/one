import { KeyedFifoQueue } from '@forepath/shared/backend/util-keyed-queue';

const DEFAULT_CHAT_TURN_QUEUE_TIMEOUT_MS = 900_000;
const MIN_CHAT_TURN_QUEUE_TIMEOUT_MS = 10_000;

/**
 * How long a turn waits for the previous turn of its chat session (`AGENT_CHAT_TURN_QUEUE_TIMEOUT_MS`, default 15
 * minutes, at least 10 s). Longer than the controller's turn timeout, so waiting turns normally time out there first.
 */
export function readChatTurnQueueTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number.parseInt(env['AGENT_CHAT_TURN_QUEUE_TIMEOUT_MS'] ?? '', 10);

  return Number.isFinite(value) && value > 0
    ? Math.max(MIN_CHAT_TURN_QUEUE_TIMEOUT_MS, value)
    : DEFAULT_CHAT_TURN_QUEUE_TIMEOUT_MS;
}

/** Raised when a turn waited longer than the queue allows for the previous turn of its chat session. */
export class ChatTurnQueueTimeoutError extends Error {
  constructor() {
    super('The chat session is busy with another turn');
    this.name = 'ChatTurnQueueTimeoutError';
  }
}

/**
 * FIFO of agent turns per chat session. A session of an assistant processes one prompt at a time; when prompts overlap,
 * every waiting turn reads the session's next answer, so answers end up at the wrong caller (other API callers,
 * console users or controller replicas sharing the chat). Turns of one chat session therefore run one after another.
 * {@link KeyedFifoQueue.acquire} rejects with {@link ChatTurnQueueTimeoutError} after its timeout.
 */
export class ChatTurnQueue extends KeyedFifoQueue {
  constructor() {
    super(() => new ChatTurnQueueTimeoutError());
  }
}
