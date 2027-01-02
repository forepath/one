import type { ProvisionedServerRecord } from './provisioned-server.types';

/** Hears of servers that the application orders. Nobody waits for it, and its errors have no effect. */
export interface ProvisionedServerListener {
  /** The server runs, and its workspace exists. */
  onCreated?(server: ProvisionedServerRecord, userId?: string): void | Promise<void>;
  /** The server is about to be deleted, and its workspace right after it. */
  onRemoved?(server: ProvisionedServerRecord, userId?: string): void | Promise<void>;
}
