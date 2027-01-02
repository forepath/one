import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import type { ModuleParts } from '../types/module-parts.types';

import { AGENT_TOOLS_PARTS } from './parts/agent-tools.parts.constants';
import { AGENTS_PARTS } from './parts/agents.parts.constants';
import { CHAT_PARTS } from './parts/chat.parts.constants';
import { CONTAINERS_PARTS } from './parts/containers.parts.constants';
import { EGRESS_PARTS } from './parts/egress.parts.constants';
import { ENVIRONMENTS_PARTS } from './parts/environments.parts.constants';
import { FILES_PARTS } from './parts/files.parts.constants';
import { GRAPHS_PARTS } from './parts/graphs.parts.constants';
import { PLATFORM_PARTS } from './parts/platform.parts.constants';
import { VERSION_CONTROL_PARTS } from './parts/version-control.parts.constants';
import { VIRTUAL_DESKTOP_PARTS } from './parts/virtual-desktop.parts.constants';

/**
 * The business areas whose code is still in this library, each with a list of its own. Routes and live connections are
 * registered in this order, so it is part of the behaviour. The spec for the routes checks it.
 */
const PARTS: readonly ModuleParts[] = [
  PLATFORM_PARTS,
  CHAT_PARTS,
  VIRTUAL_DESKTOP_PARTS,
  AGENTS_PARTS,
  GRAPHS_PARTS,
  FILES_PARTS,
  VERSION_CONTROL_PARTS,
  CONTAINERS_PARTS,
  EGRESS_PARTS,
  ENVIRONMENTS_PARTS,
  AGENT_TOOLS_PARTS,
];

/**
 * Module for agent management feature.
 * Provides controllers, services, and repository for agent CRUD operations and file system operations.
 */
@Module({
  imports: [TypeOrmModule.forFeature(PARTS.flatMap(({ entities = [] }) => entities))],
  controllers: PARTS.flatMap(({ controllers = [] }) => controllers),
  providers: PARTS.flatMap(({ providers = [] }) => providers),
  exports: PARTS.flatMap(({ exports = [] }) => exports),
})
export class AgentsModule {}
