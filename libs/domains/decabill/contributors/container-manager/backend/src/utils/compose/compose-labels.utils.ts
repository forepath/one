import { CONTAINER_OWNER_LABEL } from '../../constants/container-manager.constants';

import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';
import { resolveVariables } from './compose-variables.utils';
import { readComposeYaml } from './compose-yaml.utils';

/** Reserved after YAML decoding (escapes such as `io.decabill\x2eowner`), or not literal (interpolated key). */
function isReservedLabelKey(key: string): boolean {
  return key.includes('$') || key.trim().toLowerCase().startsWith('io.decabill.');
}

/** Decoded label keys of every service, network and volume of a compose file (none when it does not parse). */
function composeLabelKeys(text: string): string[] {
  let document: unknown;

  try {
    document = readComposeYaml(text);
  } catch (error: unknown) {
    // Docker may accept what was not read here: never let it pass unchecked.
    if (error instanceof ComposeTooComplexError || error instanceof ComposeTooLargeError) throw error;

    return [];
  }

  const root = asRecord(document);
  const keys: string[] = [];

  for (const section of ['services', 'networks', 'volumes']) {
    for (const definition of Object.values(asRecord(root?.[section]) ?? {})) {
      const labels = asRecord(definition)?.['labels'];

      if (Array.isArray(labels)) {
        keys.push(
          ...labels
            .filter((entry): entry is string => typeof entry === 'string')
            .map((entry) => entry.split('=')[0] ?? ''),
        );
      } else {
        keys.push(...Object.keys(asRecord(labels) ?? {}));
      }
    }
  }

  return keys;
}

/** True when a compose file or `.env` sets the ownership labels (reserved for the owning add-on). Throws for files that cannot be checked. */
export function setsOwnershipLabel(text: string): boolean {
  return text.includes(CONTAINER_OWNER_LABEL) || composeLabelKeys(text).some(isReservedLabelKey);
}

export function moduleNetworkText(name: string): string {
  return `The network ${name.slice(0, 80)} belongs to an add-on: names that start with decabill- are reserved`;
}

/**
 * First network with the given prefix that a file of a customer joins or declares. Services of a network answer for each
 * other's names, so nobody but the add-on may put something into its networks.
 */
export function moduleNetworkOf(
  text: string,
  env: ReadonlyArray<readonly [string, string]>,
  prefix: string,
): string | null {
  let document: unknown;

  try {
    document = readComposeYaml(text);
  } catch (error: unknown) {
    if (error instanceof ComposeTooComplexError || error instanceof ComposeTooLargeError) throw error;

    // Docker says what is wrong with it.
    return null;
  }

  const root = asRecord(document);
  const variables = new Map(env);
  const resolved = (name: string): string => {
    try {
      return resolveVariables(name, variables).trim();
    } catch {
      return name.trim();
    }
  };
  const names = [
    ...Object.entries(asRecord(root?.['networks']) ?? {}).flatMap(([key, raw]) => {
      const definition = asRecord(raw);

      // The older form is `external: { name: ... }`.
      return [definition?.['name'], asRecord(definition?.['external'])?.['name'], key];
    }),
    ...Object.values(asRecord(root?.['services']) ?? {}).map((service) => asRecord(service)?.['network_mode']),
  ];

  return (
    names
      .filter((name): name is string => typeof name === 'string')
      .map(resolved)
      .find((name) => name.toLowerCase().startsWith(prefix)) ?? null
  );
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
