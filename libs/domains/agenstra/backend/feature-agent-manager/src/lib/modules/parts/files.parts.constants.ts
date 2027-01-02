import { AgentsFilesController } from '../../controllers/agents-files.controller';
import { AgentsSystemFilesController } from '../../controllers/agents-system-files.controller';
import { AgentsWorkspaceIndexController } from '../../controllers/agents-workspace-index.controller';
import { AgentDirectoryIndexEntity } from '../../entities/agent-directory-index.entity';
import { AgentDirectoryIndexService } from '../../services/agent-directory-index.service';
import { AgentFileSystemService } from '../../services/agent-file-system.service';
import { AgentWorkspaceMountsService } from '../../services/agent-workspace-mounts.service';
import { WorkspaceChangeNotifierService } from '../../services/workspace-change-notifier.service';
import { WorkspaceInotifySupervisor } from '../../services/workspace-inotify-supervisor.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `files` adds to the module. */
export const FILES_PARTS: ModuleParts = {
  entities: [AgentDirectoryIndexEntity],
  controllers: [AgentsFilesController, AgentsSystemFilesController, AgentsWorkspaceIndexController],
  providers: [
    AgentWorkspaceMountsService,
    AgentFileSystemService,
    AgentDirectoryIndexService,
    WorkspaceChangeNotifierService,
    WorkspaceInotifySupervisor,
  ],
};
