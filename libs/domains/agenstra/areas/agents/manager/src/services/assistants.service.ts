import { DEFAULT_ASSISTANT_TYPE } from '@agenstra/agents-api';
import type { AgentProvider, AssistantsApi } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import { registerInstalledAssistant } from '../utils/installed-assistants.utils';

/**
 * The assistants that environments can use. Contributors add them.
 */
@Injectable()
export class AssistantsService implements AssistantsApi {
  private readonly logger = new Logger(AssistantsService.name);
  private readonly providers = new Map<string, AgentProvider>();

  /**
   * Register an agent provider.
   * @param provider - The agent provider implementation to register
   */
  registerProvider(provider: AgentProvider): void {
    const type = provider.getType();

    if (this.providers.has(type)) {
      this.logger.warn(`Provider with type '${type}' is already registered. Overwriting existing provider.`);
    }

    this.providers.set(type, provider);
    registerInstalledAssistant(type);
    this.logger.log(`Registered agent provider: ${type}`);
  }

  /**
   * Get an agent provider by type (unknown types get the default one).
   * @param type - The agent type identifier
   * @returns The agent provider instance
   * @throws BadRequestException if provider is not found
   */
  getProvider(type: string): AgentProvider {
    const resolvedType = type || DEFAULT_ASSISTANT_TYPE;
    const provider = this.providers.get(resolvedType) ?? this.providers.get(DEFAULT_ASSISTANT_TYPE);

    if (!provider) {
      const availableTypes = Array.from(this.providers.keys()).join(', ');

      throw new BadRequestException(
        `Agent provider with type '${resolvedType}' not found. Available types: ${availableTypes || 'none'}`,
      );
    }

    return provider;
  }

  /**
   * Check if a provider type is registered.
   * @param type - The agent type identifier
   * @returns True if provider is registered, false otherwise
   */
  hasProvider(type: string): boolean {
    return this.providers.has(type) || (type !== DEFAULT_ASSISTANT_TYPE && this.providers.has(DEFAULT_ASSISTANT_TYPE));
  }

  /**
   * Get all registered provider types.
   * @returns Array of registered provider type strings
   */
  getRegisteredTypes(): string[] {
    return Array.from(this.providers.keys());
  }
}
