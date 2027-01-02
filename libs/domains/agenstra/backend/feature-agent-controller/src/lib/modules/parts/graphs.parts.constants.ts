import { ClientsGraphController } from '../../controllers/clients-graph.controller';
import { WorkspaceGraphSnapshotEntity } from '../../entities/workspace-graph-snapshot.entity';
import { WorkspaceGraphSnapshotsRepository } from '../../repositories/workspace-graph-snapshots.repository';
import { ClientAgentGraphProxyService } from '../../services/client-agent-graph-proxy.service';
import { WorkspaceGraphChangeNotifierService } from '../../services/workspace-graph-change-notifier.service';
import { WorkspaceGraphSnapshotService } from '../../services/workspace-graph-snapshot.service';
import { WorkspaceGraphViewService } from '../../services/workspace-graph-view.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `graphs` adds to the module. */
export const GRAPHS_PARTS: ModuleParts = {
  entities: [WorkspaceGraphSnapshotEntity],
  controllers: [ClientsGraphController],
  providers: [
    ClientAgentGraphProxyService,
    WorkspaceGraphSnapshotsRepository,
    WorkspaceGraphChangeNotifierService,
    WorkspaceGraphSnapshotService,
    WorkspaceGraphViewService,
  ],
  exports: [ClientAgentGraphProxyService, WorkspaceGraphSnapshotService],
};
