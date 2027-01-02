import type { EffectivePlatformSecurityPolicy } from '@forepath/agenstra/shared/util-opencode-config';

export type OpencodeSyncStatus = 'pending' | 'synced' | 'failed';

/** Answer of the agent manager after it got a configuration. */
export interface OpencodeManagerSyncResult {
  ok: boolean;
  /** Nothing is wrong, but it has to be tried again later, for example because the container is not running. */
  defer?: boolean;
  error?: string;
  /** Models of the allow list, as `provider/model`, that OpenCode does not offer after the change. */
  unavailableModels?: string[];
}

export interface OpencodeAgentSyncResult extends OpencodeManagerSyncResult {
  /** Security policy that was sent with it. */
  platformPolicy?: EffectivePlatformSecurityPolicy;
}

/** Everything that one environment gets, merged from all layers. */
export interface OpencodeEffectivePayload {
  effective: Record<string, unknown>;
  secrets: Record<string, string>;
  platformPolicy: EffectivePlatformSecurityPolicy;
}
