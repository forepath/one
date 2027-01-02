import type { ConfigResponseDto } from '@agenstra/agents-api';
import { HOST_ISOLATION, type HostIsolationApi } from '@agenstra/containers-api';
import { ServiceAccess } from '@forepath/shared/backend/util-access';
import { Controller, Get, Inject } from '@nestjs/common';

import { ConfigService } from '../services/config.service';

/**
 * Controller for configuration endpoints.
 * Provides access to configuration parameters.
 */
@ServiceAccess()
@Controller('config')
export class ConfigController {
  constructor(
    private readonly configService: ConfigService,
    @Inject(HOST_ISOLATION) private readonly isolationCapabilities: HostIsolationApi,
  ) {}

  /**
   * Get configuration parameters.
   * @returns Configuration response DTO including Git repository URL, available agent types and isolation capabilities
   */
  @Get()
  async getConfig(): Promise<ConfigResponseDto> {
    return {
      gitRepositoryUrl: this.configService.getGitRepositoryUrl(),
      gitRepositorySetupMode: this.configService.getGitRepositorySetupMode(),
      agentTypes: this.configService.getAvailableAgentTypes(),
      isolation: this.isolationCapabilities.getCapabilities(),
    };
  }
}
