import { FileStorageModule } from '@forepath/shared/backend/util-file-storage';
import { RedisCacheModule } from '@forepath/shared/backend/util-redis-cache';
import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AgenstraSearchModule } from '../search/agenstra-search.module';
import type { ModuleParts } from '../types/module-parts.types';

import { agenstraActionCenterModule } from './agenstra-action-center.module';
import { AgenstraNotificationsModule } from './agenstra-notifications.module';
import { AgenstraUpdatesModule } from './agenstra-updates.module';
import { ContextImportModule } from './context-import.module';
import { AGENT_TASKS_PARTS } from './parts/agent-tasks.parts.constants';
import { AGENTS_PARTS } from './parts/agents.parts.constants';
import { CHAT_PARTS } from './parts/chat.parts.constants';
import { DASHBOARD_PARTS } from './parts/dashboard.parts.constants';
import { DEPLOYMENTS_PARTS } from './parts/deployments.parts.constants';
import { EGRESS_PARTS } from './parts/egress.parts.constants';
import { ENVIRONMENTS_PARTS } from './parts/environments.parts.constants';
import { FILES_PARTS } from './parts/files.parts.constants';
import { GRAPHS_PARTS } from './parts/graphs.parts.constants';
import { IDENTITY_PARTS } from './parts/identity.parts.constants';
import { KNOWLEDGE_PARTS } from './parts/knowledge.parts.constants';
import { NOTIFICATIONS_PARTS } from './parts/notifications.parts.constants';
import { OPENAI_API_PARTS } from './parts/openai-api.parts.constants';
import { PLATFORM_PARTS } from './parts/platform.parts.constants';
import { PROVISIONING_PARTS } from './parts/provisioning.parts.constants';
import { SEARCH_PARTS } from './parts/search.parts.constants';
import { STATISTICS_PARTS } from './parts/statistics.parts.constants';
import { TICKETS_PARTS } from './parts/tickets.parts.constants';
import { VERSION_CONTROL_PARTS } from './parts/version-control.parts.constants';
import { VIRTUAL_DESKTOP_PARTS } from './parts/virtual-desktop.parts.constants';
import { WORKSPACES_PARTS } from './parts/workspaces.parts.constants';
import { StatisticsModule } from './statistics.module';

/**
 * The business areas whose code is still in this library, each with a list of its own. Routes and live connections are
 * registered in this order, so it is part of the behaviour. The spec for the routes checks it.
 */
const PARTS: readonly ModuleParts[] = [
  PLATFORM_PARTS,
  IDENTITY_PARTS,
  WORKSPACES_PARTS,
  PROVISIONING_PARTS,
  ENVIRONMENTS_PARTS,
  AGENTS_PARTS,
  FILES_PARTS,
  SEARCH_PARTS,
  VERSION_CONTROL_PARTS,
  EGRESS_PARTS,
  GRAPHS_PARTS,
  CHAT_PARTS,
  VIRTUAL_DESKTOP_PARTS,
  TICKETS_PARTS,
  KNOWLEDGE_PARTS,
  AGENT_TASKS_PARTS,
  DEPLOYMENTS_PARTS,
  OPENAI_API_PARTS,
  STATISTICS_PARTS,
  DASHBOARD_PARTS,
  NOTIFICATIONS_PARTS,
];

/**
 * Module for agent clients feature.
 * Provides controllers, services, and repository for agent CRUD operations and file system operations.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature(PARTS.flatMap(({ entities = [] }) => entities)),
    RedisCacheModule,
    FileStorageModule,
    AgenstraSearchModule,
    AgenstraNotificationsModule,
    AgenstraUpdatesModule,
    agenstraActionCenterModule,
    StatisticsModule,
    forwardRef(() => ContextImportModule),
  ],
  controllers: PARTS.flatMap(({ controllers = [] }) => controllers),
  providers: PARTS.flatMap(({ providers = [] }) => providers),
  exports: PARTS.flatMap(({ exports = [] }) => exports),
})
export class ClientsModule {}
