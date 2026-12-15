import { isRawPublicKey, publicKeyFromPrivatePem } from '@forepath/decabill/shared/util-node-agent-protocol';

import { readJsonFile, writePrivateJson, type AgentPaths } from './agent-config';

/** Agent identity after enrollment (state.json, 0600, root only). */
export interface AgentState {
  nodeId: string;
  tenantId: string;
  serverPublicKey: string;
  identityPrivateKeyPem: string;
  /** Epoch ms when the current identity key was created (drives rotation). */
  identityCreatedAt: number;
  /** Key sent in a rotation request that the server has not confirmed yet (crash-safe rotation). */
  pendingIdentityPrivateKeyPem?: string;
}

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseAgentState(raw: unknown): AgentState | null {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;

  if (
    !value ||
    typeof value['nodeId'] !== 'string' ||
    !ID_PATTERN.test(value['nodeId']) ||
    typeof value['tenantId'] !== 'string' ||
    !isRawPublicKey(value['serverPublicKey']) ||
    typeof value['identityPrivateKeyPem'] !== 'string' ||
    typeof value['identityCreatedAt'] !== 'number'
  ) {
    return null;
  }

  try {
    publicKeyFromPrivatePem(value['identityPrivateKeyPem']);
  } catch {
    return null;
  }

  const pending = value['pendingIdentityPrivateKeyPem'];

  return {
    nodeId: value['nodeId'],
    tenantId: value['tenantId'],
    serverPublicKey: value['serverPublicKey'],
    identityPrivateKeyPem: value['identityPrivateKeyPem'],
    identityCreatedAt: value['identityCreatedAt'],
    pendingIdentityPrivateKeyPem: typeof pending === 'string' && pending ? pending : undefined,
  };
}

export class AgentStateStore {
  constructor(private readonly paths: AgentPaths) {}

  async load(): Promise<AgentState | null> {
    try {
      return parseAgentState(await readJsonFile(this.paths.stateFile));
    } catch {
      return null;
    }
  }

  async save(state: AgentState): Promise<void> {
    await writePrivateJson(this.paths.stateFile, state);
  }
}
