import { ClientAgentFilesController } from '../../controllers/client-agent-files.controller';
import { ClientAgentFileSystemProxyService } from '../../services/client-agent-file-system-proxy.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `files` adds to the module. */
export const FILES_PARTS: ModuleParts = {
  controllers: [ClientAgentFilesController],
  providers: [ClientAgentFileSystemProxyService],
  exports: [ClientAgentFileSystemProxyService],
};
