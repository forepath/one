import {
  type DeploymentProviderRunSnapshot,
  parseDeploymentDate,
} from '@forepath/agenstra/backend/util-contributor-host';
import type {
  DeploymentRunConclusion,
  DeploymentRunJobSummary,
  DeploymentRunStatus,
} from '@forepath/agenstra/shared/util-opencode-config';

import type { GitLabJob, GitLabPipelineRun } from '../types/gitlab.types';

/** Normalized status + conclusion of a GitLab pipeline / job status. */
export function mapGitLabStatus(status: string | null | undefined): {
  status: DeploymentRunStatus;
  conclusion: DeploymentRunConclusion | null;
} {
  switch ((status ?? '').toLowerCase()) {
    case 'running':
    case 'canceling':
      return { status: 'in_progress', conclusion: null };
    case 'success':
      return { status: 'completed', conclusion: 'success' };
    case 'failed':
      return { status: 'completed', conclusion: 'failure' };
    case 'canceled':
    case 'cancelled':
      return { status: 'completed', conclusion: 'cancelled' };
    case 'skipped':
      return { status: 'completed', conclusion: 'skipped' };
    case 'manual':
      // Blocked on a manual job: nothing runs until someone acts in GitLab.
      return { status: 'completed', conclusion: 'neutral' };
    default:
      // created, waiting_for_resource, preparing, pending, scheduled, waiting_for_callback
      return { status: 'queued', conclusion: null };
  }
}

export function toRunSnapshot(pipeline: GitLabPipelineRun): DeploymentProviderRunSnapshot {
  const mapped = mapGitLabStatus(pipeline.status);

  return {
    providerRunId: String(pipeline.id),
    name: pipeline.name || `Pipeline #${pipeline.iid ?? pipeline.id}`,
    status: mapped.status,
    conclusion: mapped.conclusion,
    ref: pipeline.ref ?? null,
    sha: pipeline.sha ?? null,
    url: pipeline.web_url ?? null,
    startedAt: parseDeploymentDate(pipeline.started_at),
    completedAt: mapped.status === 'completed' ? parseDeploymentDate(pipeline.finished_at) : null,
  };
}

export function toJobSummary(job: GitLabJob): DeploymentRunJobSummary {
  const mapped = mapGitLabStatus(job.status);

  return {
    id: String(job.id),
    name: job.stage ? `${job.stage}: ${job.name}` : job.name,
    status: mapped.status,
    conclusion: mapped.conclusion,
    startedAt: parseDeploymentDate(job.started_at)?.toISOString() ?? null,
    completedAt: parseDeploymentDate(job.finished_at)?.toISOString() ?? null,
    url: job.web_url ?? null,
  };
}
