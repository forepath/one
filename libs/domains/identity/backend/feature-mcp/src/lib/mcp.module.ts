import {
  McpActivityEntity,
  McpSettingsEntity,
  UserEntity,
  UserPersonalAccessTokenEntity,
} from '@forepath/identity/backend';
import { type DynamicModule, Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MCP_MODULE_OPTIONS } from './constants/mcp.constants';
import { McpSettingsController } from './controllers/mcp-settings.controller';
import { McpController } from './controllers/mcp.controller';
import { McpHttpDispatcher } from './dispatch/http-dispatcher.service';
import { McpInternalConnectionService } from './dispatch/internal-connection.service';
import { McpSocketDispatcher } from './dispatch/socket-dispatcher.service';
import type { McpModuleOptions } from './mcp-module.options';
import { McpActivityService } from './services/mcp-activity.service';
import { McpCatalogService } from './services/mcp-catalog.service';
import { McpLimitsService } from './services/mcp-limits.service';
import { McpPolicyService } from './services/mcp-policy.service';
import { McpServerService } from './services/mcp-server.service';
import { McpToolsService } from './services/mcp-tools.service';

/** Remote MCP server of a product API: `/api/mcp` and its administration below `/api/mcp-settings`. */
@Module({})
export class McpModule {
  static register(options: McpModuleOptions): DynamicModule {
    return {
      module: McpModule,
      imports: [
        DiscoveryModule,
        TypeOrmModule.forFeature([McpSettingsEntity, McpActivityEntity, UserEntity, UserPersonalAccessTokenEntity]),
      ],
      controllers: [McpController, McpSettingsController],
      providers: [
        { provide: MCP_MODULE_OPTIONS, useValue: options },
        McpCatalogService,
        McpPolicyService,
        McpActivityService,
        McpLimitsService,
        McpInternalConnectionService,
        McpHttpDispatcher,
        McpSocketDispatcher,
        McpToolsService,
        McpServerService,
      ],
    };
  }
}
