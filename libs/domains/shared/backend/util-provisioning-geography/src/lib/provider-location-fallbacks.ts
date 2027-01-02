const registeredLabels = new Map<string, Record<string, string>>();

/** Names of the locations of a provider that is registered as a contributor. */
export function registerProviderLocationLabels(providerId: string, labels: Readonly<Record<string, string>>): void {
  registeredLabels.set(providerId, { ...labels });
}

export function getProviderLocationFallbackLabels(providerId: string): Record<string, string> {
  return registeredLabels.get(providerId) ?? {};
}
