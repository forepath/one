import { AgentLifecycleHookSourceService } from '../../contributor-host/agents/agent-lifecycle-hook-source.service';
import { ChatOfAgentsService } from '../../contributor-host/agents/chat-of-agents.service';
import { EgressOfAgentsService } from '../../contributor-host/agents/egress-of-agents.service';
import { FilesOfAgentsService } from '../../contributor-host/agents/files-of-agents.service';
import { GraphsOfAgentsService } from '../../contributor-host/agents/graphs-of-agents.service';
import { VersionControlOfAgentsService } from '../../contributor-host/agents/version-control-of-agents.service';
import { VirtualDesktopOfAgentsService } from '../../contributor-host/agents/virtual-desktop-of-agents.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** The area `agents` has a library of its own. This is what the areas in here do when something happens to an environment. */
export const AGENTS_PARTS: ModuleParts = {
  providers: [
    AgentLifecycleHookSourceService,
    ChatOfAgentsService,
    EgressOfAgentsService,
    FilesOfAgentsService,
    GraphsOfAgentsService,
    VersionControlOfAgentsService,
    VirtualDesktopOfAgentsService,
  ],
  exports: [AgentLifecycleHookSourceService],
};
