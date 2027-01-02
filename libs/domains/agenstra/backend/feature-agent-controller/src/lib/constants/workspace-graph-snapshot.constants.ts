import { defineJobTarget } from '@forepath/shared/backend/util-queue';

export interface WorkspaceGraphSnapshotPayload {
  clientId: string;
  /** Time of the first change the job waits for. */
  since?: number;
  /** Second job for changes made while the first one runs. */
  followUp?: 'next';
}

/** Change-driven rebuild of one workspace graph snapshot (delayed for the quiet period). */
export const workspaceGraphSnapshotTarget = defineJobTarget<WorkspaceGraphSnapshotPayload>({
  name: 'workspace-graph-snapshot',
  queue: 'knowledge',
  id: ({ clientId, followUp }) => ['workspace-graph-snapshot', clientId, followUp],
  attempts: 1,
});
