function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * `provider/model` refs whitelisted in an OpenCode wire config (`provider.<id>.whitelist`), in config order.
 */
export function whitelistedModelRefs(wire: unknown): string[] {
  const providers = isPlainObject(wire) ? wire['provider'] : undefined;

  if (!isPlainObject(providers)) {
    return [];
  }

  const refs: string[] = [];

  for (const [providerId, entry] of Object.entries(providers)) {
    const whitelist = isPlainObject(entry) ? entry['whitelist'] : undefined;

    if (!Array.isArray(whitelist)) {
      continue;
    }

    for (const modelId of whitelist) {
      if (typeof modelId === 'string' && modelId.trim()) {
        refs.push(`${providerId}/${modelId.trim()}`);
      }
    }
  }

  return [...new Set(refs)];
}

/**
 * `provider/model` refs OpenCode offers according to its `GET /config/providers` response
 * (`{ providers: [{ id, models: { [key]: { id } } }] }`).
 */
export function offeredModelRefs(providersResponse: unknown): Set<string> {
  const offered = new Set<string>();
  const providers = isPlainObject(providersResponse) ? providersResponse['providers'] : undefined;

  if (!Array.isArray(providers)) {
    return offered;
  }

  for (const provider of providers) {
    if (!isPlainObject(provider) || typeof provider['id'] !== 'string' || !isPlainObject(provider['models'])) {
      continue;
    }

    for (const [key, model] of Object.entries(provider['models'])) {
      offered.add(`${provider['id']}/${key}`);

      if (isPlainObject(model) && typeof model['id'] === 'string') {
        offered.add(`${provider['id']}/${model['id']}`);
      }
    }
  }

  return offered;
}

/**
 * Whitelisted refs OpenCode does not offer. OpenCode silently drops models that are deprecated in the models.dev
 * catalog (or alpha without experimental models) even when they are whitelisted, and offers nothing for a provider
 * it cannot use, so a successful config PATCH alone does not mean the models show up.
 */
export function unofferedWhitelistedModels(wire: unknown, providersResponse: unknown): string[] {
  const offered = offeredModelRefs(providersResponse);

  return whitelistedModelRefs(wire).filter((ref) => !offered.has(ref));
}
