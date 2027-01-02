import type { AppStoreEntryNameReason } from '../dto/app-store-swarm.dto';
import type { WebCleanupKind } from '../types/app-store-installation.types';

/** Kept alive while the work goes on; a process that stopped is replaced after it. */
export const LEASE_SECONDS = 3 * 60;

export const HEARTBEAT_MS = 45_000;

/** A gateway that stopped is found after this time. */
export const CHECK_INTERVAL_MS = 2 * 60_000;

/** A server that does not answer is not asked in every run. */
export const RETRY_INTERVAL_MS = 60_000;

/** The servers of a swarm can be changed while the work goes on. */
export const MAX_ROUNDS = 3;

export const CLEANUP_ORDER: readonly WebCleanupKind[] = ['gateway', 'records', 'names', 'network'];

export const CLEANUP_NAMES: Record<WebCleanupKind, string> = {
  gateway: 'Gateway',
  records: 'DNS records',
  names: 'DNS records or random addresses',
  network: 'Network',
};

export const ENTRY_NAME_REASONS: Record<AppStoreEntryNameReason, string> = {
  name_in_use: 'An application of the new server already uses this name.',
  domain_missing: 'The domain is not available on the new server.',
  no_hostname: 'The new server has no host name.',
  no_address: 'The new server has no public IPv4 address.',
  needs_entry: 'The application needs a server that receives its web address.',
};
