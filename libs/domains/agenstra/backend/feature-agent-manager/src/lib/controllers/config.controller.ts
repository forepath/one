import { HOST_ISOLATION, type HostIsolationApi } from '@agenstra/containers-api';
import { ServiceAccess } from '@forepath/identity/backend';
import { Controller, Get, Inject, Optional } from '@nestjs/common';

import { ConfigResponseDto } from '../dto/config-response.dto';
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
    @Optional() @Inject(HOST_ISOLATION) private readonly isolationCapabilities?: HostIsolationApi,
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
      ...(this.isolationCapabilities ? { isolation: this.isolationCapabilities.getCapabilities() } : {}),
    };
  }
}
