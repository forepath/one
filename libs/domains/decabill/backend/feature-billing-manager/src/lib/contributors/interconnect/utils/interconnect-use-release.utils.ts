/**
 * Add-ons that run something over a network (see `InterconnectModuleApi.setUse`) get the chance to take a server out in
 * order before it loses the network, because its service ends. Process-wide, one per module.
 */
export type InterconnectUseRelease = (itemId: string) => Promise<void>;

const releases = new Map<string, InterconnectUseRelease>();

export function registerInterconnectUseRelease(module: string, release: InterconnectUseRelease): void {
  releases.set(module, release);
}

/** Never throws: the service ends in any case. */
export async function releaseInterconnectUses(itemId: string): Promise<void> {
  for (const release of releases.values()) await release(itemId).catch(() => undefined);
}

/** Tests only. */
export function clearInterconnectUseReleases(): void {
  releases.clear();
}
