import type { AgentLifecycleHook, AgentLifecycleHookSource } from '@agenstra/agents-api';
import { Injectable } from '@nestjs/common';

import { ChatOfAgentsService } from './chat-of-agents.service';
import { EgressOfAgentsService } from './egress-of-agents.service';
import { FilesOfAgentsService } from './files-of-agents.service';
import { GraphsOfAgentsService } from './graphs-of-agents.service';
import { VersionControlOfAgentsService } from './version-control-of-agents.service';
import { VirtualDesktopOfAgentsService } from './virtual-desktop-of-agents.service';

/**
 * The hooks of the areas that are still part of this library. An area that moves takes its hook along and registers it
 * with `contributes: [AGENT_LIFECYCLE_HOOKS(...)]`. The order does not matter in here, see `AGENT_LIFECYCLE_ORDER`.
 */
@Injectable()
export class AgentLifecycleHookSourceService implements AgentLifecycleHookSource {
  private readonly hooks: readonly AgentLifecycleHook[];

  constructor(
    versionControl: VersionControlOfAgentsService,
    virtualDesktop: VirtualDesktopOfAgentsService,
    egress: EgressOfAgentsService,
    chat: ChatOfAgentsService,
    files: FilesOfAgentsService,
    graphs: GraphsOfAgentsService,
  ) {
    this.hooks = [versionControl, virtualDesktop, egress, chat, files, graphs];
  }

  listHooks(): readonly AgentLifecycleHook[] {
    return this.hooks;
  }
}
