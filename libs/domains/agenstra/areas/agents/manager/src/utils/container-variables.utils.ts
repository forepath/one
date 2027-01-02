import { extractNetworkSecrets } from '@forepath/agenstra/shared/util-opencode-config';

import type { ContainerVariables } from '../types/agent-environment.types';

/** Names as in POSIX only. They come from a configuration and become entries for Docker and keys of objects. */
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const isVariableName = (name: string): boolean => VARIABLE_NAME.test(name) && name !== '__proto__';

/**
 * All variables that a configuration decides about. Without a value they are removed from the container. The ones of the
 * policy come last: while an egress guard is in force, every proxy variable has to lead to it.
 */
export function planContainerVariables({
  secrets,
  variables: { managedKeys, values },
  policy,
}: ContainerVariables): Record<string, string | undefined> {
  const planned: Record<string, string | undefined> = {
    HTTP_PROXY: undefined,
    HTTPS_PROXY: undefined,
    NO_PROXY: undefined,
    NODE_EXTRA_CA_CERTS: undefined,
  };

  for (const name of managedKeys) {
    if (isVariableName(name)) planned[name] = undefined;
  }

  for (const [name, value] of [...Object.entries(extractNetworkSecrets(secrets)), ...Object.entries(values)]) {
    if (isVariableName(name)) planned[name] = value;
  }

  return Object.assign(planned, policy.environment);
}

export function hasChanges(
  planned: Readonly<Record<string, string | undefined>>,
  current: Readonly<Record<string, string>>,
): boolean {
  return Object.entries(planned).some(([name, value]) => current[name] !== value);
}
