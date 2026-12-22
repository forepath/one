/**
 * Interfaces created and managed by other add-on modules, recognized by name prefix (e.g. Interconnect registers
 * `dic-`). The Network Manager shows them with their owner and never offers to manage them, without importing the
 * owning module. Modules register at module init; process-wide, first registration of a prefix wins.
 */

export interface NetworkRowOwner {
  /** Module key of the owner (`interconnect`). */
  module: string;
  /** Display name (`Interconnect`). */
  label: string;
}

/** Prefixes: a valid interface name start of at most 14 characters. */
const OWNER_PREFIX_PATTERN = /^[a-z][a-z0-9_.-]{0,13}$/;
const MODULE_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const owners = new Map<string, NetworkRowOwner>();

export function registerNetworkInterfaceOwner(prefix: string, module: string, label: string): void {
  if (!OWNER_PREFIX_PATTERN.test(prefix)) {
    throw new Error(`Invalid interface owner prefix: ${prefix}`);
  }

  if (!MODULE_KEY_PATTERN.test(module)) {
    throw new Error(`Invalid interface owner module: ${module}`);
  }

  if (!owners.has(prefix)) {
    owners.set(prefix, { module, label: label.trim().slice(0, 64) || module });
  }
}

/** Owner of an interface name (longest matching prefix), null when no module claims it. */
export function resolveNetworkInterfaceOwner(name: string): NetworkRowOwner | null {
  let best: { prefix: string; owner: NetworkRowOwner } | null = null;

  for (const [prefix, owner] of owners) {
    if (name.startsWith(prefix) && (!best || prefix.length > best.prefix.length)) {
      best = { prefix, owner };
    }
  }

  return best ? { ...best.owner } : null;
}

/** Tests only. */
export function clearNetworkInterfaceOwners(): void {
  owners.clear();
}
