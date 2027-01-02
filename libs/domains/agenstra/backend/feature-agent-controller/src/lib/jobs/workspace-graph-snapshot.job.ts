import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import {
  workspaceGraphSnapshotTarget,
  type WorkspaceGraphSnapshotPayload,
} from '../constants/workspace-graph-snapshot.constants';
import { WorkspaceGraphSnapshotService } from '../services/workspace-graph-snapshot.service';

@Injectable()
export class WorkspaceGraphSnapshotRunner implements JobRunner<WorkspaceGraphSnapshotPayload> {
  constructor(private readonly snapshots: WorkspaceGraphSnapshotService) {}

  async run({ clientId }: WorkspaceGraphSnapshotPayload): Promise<void> {
    await this.snapshots.runDirtyRebuild(clientId);
  }
}

/** Builds the graph of a workspace again after a change. */
export const workspaceGraphSnapshotJob = defineJob<WorkspaceGraphSnapshotPayload>({
  ...workspaceGraphSnapshotTarget,
  run: WorkspaceGraphSnapshotRunner,
  timeout: '30m',
  visible: ['clientId', 'followUp'],
});
