import type { EffectivePlatformSecurityPolicy } from '@forepath/agenstra/shared/util-opencode-config';

/**
 * What the agent controller needs to know about the configuration of an assistant. Administrators save it for all
 * workspaces or for one, and users for one environment. The contributor merges the layers and brings them to the
 * environments.
 */
export interface AssistantConfigurationProvider {
  /** Key of the contributor. Environments store it as the type of their assistant. */
  getType(): string;
  /**
   * Tables that tell what did not reach an environment. Each has the columns `client_id`, `agent_id`, `last_error`,
   * `updated_at` and `sync_status`, which is `failed` in that case.
   */
  readonly syncTables: readonly string[];
  /** Policy for outgoing connections and messages of an environment, merged from all layers. */
  buildPlatformPolicy(clientId: string, agentId: string): Promise<EffectivePlatformSecurityPolicy>;
  /** The same for an environment that does not exist yet. */
  buildCreationPlatformPolicy(clientId: string): Promise<EffectivePlatformSecurityPolicy>;
  /** Brings everything to an environment again, for example after a restart. Errors stay in the contributor. */
  synchronize(clientId: string, agentId: string): void;
  /** The environment gets its configuration with the next run of the background job. */
  markPending(clientId: string, agentId: string): Promise<unknown>;
  /** Called after the environment was deleted. */
  forget(clientId: string, agentId: string): Promise<void>;
}
