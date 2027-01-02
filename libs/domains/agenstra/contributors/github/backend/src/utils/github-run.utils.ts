import {
  type DeploymentProviderRunSnapshot,
  parseDeploymentDate,
} from '@forepath/agenstra/backend/util-contributor-host';
import type {
  DeploymentRunConclusion,
  DeploymentRunJobSummary,
  DeploymentRunStatus,
} from '@forepath/agenstra/shared/util-opencode-config';

import type { GitHubJob, GitHubRun } from '../types/github.types';

export function mapGitHubStatus(status: string | null | undefined): DeploymentRunStatus {
  switch ((status ?? '').toLowerCase()) {
    case 'in_progress':
      return 'in_progress';
    case 'completed':
      return 'completed';
    default:
      // queued, requested, waiting, pending
      return 'queued';
  }
}

export function mapGitHubConclusion(conclusion: string | null | undefined): DeploymentRunConclusion | null {
  switch ((conclusion ?? '').toLowerCase()) {
    case '':
      return null;
    case 'success':
      return 'success';
    case 'cancelled':
      return 'cancelled';
    case 'skipped':
      return 'skipped';
    case 'timed_out':
      return 'timed_out';
    case 'neutral':
    case 'stale':
      return 'neutral';
    default:
      // failure, action_required, startup_failure
      return 'failure';
  }
}

/** A run that GitHub has accepted but not described yet. */
export function queuedSnapshot(
  ref: string,
  providerRunId: string | null,
  url: string | null,
): DeploymentProviderRunSnapshot {
  return {
    providerRunId,
    name: null,
    status: 'queued',
    conclusion: null,
    ref,
    sha: null,
    url,
    startedAt: null,
    completedAt: null,
  };
}

export function toRunSnapshot(run: GitHubRun): DeploymentProviderRunSnapshot {
  const status = mapGitHubStatus(run.status);

  return {
    providerRunId: String(run.id),
    name: run.display_title || run.name || null,
    status,
    conclusion: status === 'completed' ? mapGitHubConclusion(run.conclusion) : null,
    ref: run.head_branch ?? null,
    sha: run.head_sha ?? null,
    url: run.html_url ?? null,
    startedAt: parseDeploymentDate(run.run_started_at ?? run.created_at),
    completedAt: status === 'completed' ? parseDeploymentDate(run.updated_at) : null,
  };
}

export function toJobSummary(job: GitHubJob): DeploymentRunJobSummary {
  const status = mapGitHubStatus(job.status);

  return {
    id: String(job.id),
    name: job.name,
    status,
    conclusion: status === 'completed' ? mapGitHubConclusion(job.conclusion) : null,
    startedAt: parseDeploymentDate(job.started_at)?.toISOString() ?? null,
    completedAt: parseDeploymentDate(job.completed_at)?.toISOString() ?? null,
    url: job.html_url ?? null,
  };
}
