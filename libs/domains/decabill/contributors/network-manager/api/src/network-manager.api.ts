import type { BindableAddress, NetworkHostState } from './types/network-host-state.types';
import type {
  NetworkManagerTarget,
  NetworkOwnedChangePlan,
  NetworkOwnedChangeResult,
  NetworkOwnedRemovalPlan,
  NetworkOwnedRows,
  NetworkOwner,
  NetworkReadiness,
} from './types/network-owned-change.types';

/**
 * What other add-ons can ask of Network. They never touch the firewall or the network of a server themselves: they
 * declare rows that they own, and every change runs through the pipeline of Network. So it shares the locks, the
 * confirmation with automatic rollback, the history and the audit trail with the changes of customers.
 *
 * Customers and administrators see owned rows with their owner and cannot remove them. Nothing here checks who asks:
 * the calling add-on authorizes its own users. The service has to be live with Network active, and for changes the
 * tooling has to be installed (409 `NETWORK_TOOLING_MISSING` otherwise, wait for {@link getReadiness} first).
 */
export interface NetworkManagerApi {
  /** Cheap: the stored summary first, a live check is kept for a minute. Starts a lost installation again. */
  getReadiness(target: NetworkManagerTarget): Promise<NetworkReadiness>;
  /** Without side effects, for reading requests: never asks the server and starts nothing. Unknown is `pending`. */
  peekReadiness(target: NetworkManagerTarget): Promise<NetworkReadiness>;
  /** Installs the tooling when it is missing and no installation runs, for example after `failed`. */
  ensureTooling(target: NetworkManagerTarget): Promise<{ started: boolean; installed: boolean }>;
  /**
   * Adds and removes owned rows and runs files and commands of the owner in one change with automatic rollback. The
   * owner's commands run after those of Network, its rollback before. Rows that exist already are no change.
   * Throws BadRequestException (invalid input, a rule that would block SSH or the node agent, limits),
   * NotFoundException (no live service, Network not active) and ConflictException (busy, tooling missing, unreachable,
   * failed).
   */
  applyOwnedChange(
    target: NetworkManagerTarget,
    owner: NetworkOwner,
    plan: NetworkOwnedChangePlan,
  ): Promise<NetworkOwnedChangeResult>;
  /** Removes all rows of an add-on, or those of one reference, on the server as well. */
  removeOwned(
    target: NetworkManagerTarget,
    ownerModule: string,
    ownerRef?: string,
    plan?: NetworkOwnedRemovalPlan,
  ): Promise<NetworkOwnedChangeResult>;
  /** Only in the database, for the end of a subscription: the server is deleted right after. */
  deleteOwnedRows(target: NetworkManagerTarget, ownerModule: string): Promise<void>;
  listOwned(target: NetworkManagerTarget, ownerModule: string): Promise<NetworkOwnedRows>;
  /** Live state of the server. Throws ConflictException when it cannot be reached. */
  detect(target: NetworkManagerTarget): Promise<NetworkHostState>;
  /** Addresses that services can bind to: global unicast of its own interfaces, without container bridges. */
  listBindableAddresses(target: NetworkManagerTarget): Promise<BindableAddress[]>;
}
