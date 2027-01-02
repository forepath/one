import {
  deploymentFetch,
  type DeploymentDispatchedRunRequest,
  type DeploymentPipelineProvider,
  type DeploymentProviderConnection,
  deploymentProviderHttpError,
  type DeploymentProviderRunSnapshot,
  type DeploymentProviderTestResult,
  type DeploymentProviderTriggerRequest,
  joinDeploymentJobLogs,
  parseDeploymentDate,
  readDeploymentJson,
  readDeploymentTextTail,
  sanitizeDeploymentProviderMessage,
  sleepDeployment,
} from '@forepath/agenstra/backend/util-contributor-host';
import type {
  ConnectionAuthType,
  DeploymentBranchSummary,
  DeploymentProviderWorkflowSummary,
  DeploymentRepositorySummary,
  DeploymentRunJobSummary,
  DeploymentRunLogs,
} from '@forepath/agenstra/shared/util-opencode-config';
import { BadRequestException, HttpException } from '@nestjs/common';

import { GitHubClient } from '../clients/github.client';
import { GITHUB_DEFAULT_API, GITHUB_KEY, GITHUB_NAME } from '../constants/github.constants';
import type { GitHubJob, GitHubRepo, GitHubRun } from '../types/github.types';
import { apiBaseOf, numericId, repositoryPath, workflowSegment } from '../utils/github-path.utils';
import { queuedSnapshot, toJobSummary, toRunSnapshot } from '../utils/github-run.utils';

const REPOSITORY_PAGES_MAX = 5;
const RUN_LOG_JOBS_MAX = 20;

/**
 * GitHub Actions adapter (github.com and GitHub Enterprise Server `https://host/api/v3`).
 * Auth: `app` (GitHub App JWT → installation access token, cached in memory per connection) or `token` (PAT).
 */
export class GitHubPipeline implements DeploymentPipelineProvider {
  readonly provider = GITHUB_KEY;
  readonly displayName = GITHUB_NAME;
  readonly icon = 'github';
  readonly authTypes: readonly ConnectionAuthType[] = ['app', 'token'];
  readonly missingWorkflowMessage = 'workflow is required for GitHub Actions (workflow file name or id)';

  /** Delay between attempts when resolving the run created by a `workflow_dispatch` (overridable in tests). */
  dispatchResolveDelayMs = 1_500;
  dispatchResolveAttempts = 3;

  constructor(private readonly client = new GitHubClient()) {}

  async testConnection(connection: DeploymentProviderConnection): Promise<DeploymentProviderTestResult> {
    try {
      if (connection.authType === 'app') {
        const res = await this.client.getJson<{ total_count?: number }>(
          connection,
          'test connection',
          '/installation/repositories?per_page=1',
        );

        return { ok: true, message: `GitHub App installation can access ${res?.total_count ?? 0} repositories` };
      }

      const user = await this.client.getJson<{ login?: string }>(connection, 'test connection', '/user');

      return { ok: true, message: user?.login ? `Authenticated as ${user.login}` : 'Authenticated' };
    } catch (error) {
      return { ok: false, message: this.safeMessage(error, connection) };
    }
  }

  async listRepositories(
    connection: DeploymentProviderConnection,
    search?: string,
  ): Promise<DeploymentRepositorySummary[]> {
    const repos: GitHubRepo[] = [];

    for (let page = 1; page <= REPOSITORY_PAGES_MAX; page++) {
      let batch: GitHubRepo[];

      if (connection.authType === 'app') {
        const res = await this.client.getJson<{ repositories?: GitHubRepo[] }>(
          connection,
          'list repositories',
          `/installation/repositories?per_page=100&page=${page}`,
        );

        batch = res?.repositories ?? [];
      } else {
        batch =
          (await this.client.getJson<GitHubRepo[]>(
            connection,
            'list repositories',
            `/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`,
          )) ?? [];
      }

      repos.push(...batch);

      if (batch.length < 100) {
        break;
      }
    }

    const needle = search?.trim().toLowerCase();

    return repos
      .filter((r) => !needle || r.full_name.toLowerCase().includes(needle))
      .map((r) => ({
        id: r.full_name,
        name: r.name,
        fullName: r.full_name,
        defaultBranch: r.default_branch ?? null,
        url: r.html_url ?? null,
        private: Boolean(r.private),
      }));
  }

  async listBranches(connection: DeploymentProviderConnection, repository: string): Promise<DeploymentBranchSummary[]> {
    const repo = repositoryPath(repository);
    const info = await this.client.getJson<{ default_branch?: string }>(connection, 'load repository', repo);
    const branches =
      (await this.client.getJson<Array<{ name: string; commit?: { sha?: string } }>>(
        connection,
        'list branches',
        `${repo}/branches?per_page=100`,
      )) ?? [];

    return branches.map((b) => ({
      name: b.name,
      sha: b.commit?.sha ?? null,
      default: b.name === info?.default_branch,
    }));
  }

  async listWorkflows(
    connection: DeploymentProviderConnection,
    repository: string,
  ): Promise<DeploymentProviderWorkflowSummary[]> {
    const res = await this.client.getJson<{
      workflows?: Array<{ id: number; name: string; path?: string; state?: string }>;
    }>(connection, 'list workflows', `${repositoryPath(repository)}/actions/workflows?per_page=100`);

    return (res?.workflows ?? []).map((w) => ({
      id: String(w.id),
      name: w.name,
      path: w.path ?? null,
      state: w.state ?? null,
    }));
  }

  async trigger(
    connection: DeploymentProviderConnection,
    request: DeploymentProviderTriggerRequest,
  ): Promise<DeploymentProviderRunSnapshot> {
    if (!request.workflow) {
      throw new BadRequestException('GitHub deployments require a workflow');
    }

    const repo = repositoryPath(request.repository);
    const workflow = workflowSegment(request.workflow);
    // Small skew allowance: GitHub stamps `created_at` with its own clock.
    const dispatchedAt = new Date(Date.now() - 5_000);
    const body: Record<string, unknown> = { ref: request.ref, inputs: request.inputs ?? {} };

    // github.com returns the created run (HTTP 200) when asked; GHES versions without support reject unknown keys.
    if (apiBaseOf(connection) === GITHUB_DEFAULT_API) {
      body['return_run_details'] = true;
    }

    const ctx = this.client.contextOf(connection, 'trigger workflow');
    const res = await this.client.request(connection, `${repo}/actions/workflows/${workflow}/dispatches`, ctx, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    });

    if (res.status === 200) {
      const details = await readDeploymentJson<{ workflow_run_id?: number; html_url?: string } | undefined>(res, ctx);

      if (details?.workflow_run_id) {
        try {
          return await this.getRun(connection, request.repository, String(details.workflow_run_id));
        } catch {
          return queuedSnapshot(request.ref, String(details.workflow_run_id), details.html_url ?? null);
        }
      }
    }

    for (let attempt = 0; attempt < this.dispatchResolveAttempts; attempt++) {
      await sleepDeployment(this.dispatchResolveDelayMs);

      const found = await this.resolveDispatchedRun(connection, {
        repository: request.repository,
        workflow: request.workflow,
        ref: request.ref,
        dispatchedAt,
      });

      if (found) {
        return found;
      }
    }

    // Not visible yet: the runs service resolves it later through `resolveDispatchedRun`.
    return queuedSnapshot(request.ref, null, null);
  }

  /**
   * Finds the run created by a `workflow_dispatch` at or after `dispatchedAt` (newest first), or null when GitHub has
   * not listed it yet. Used right after {@link trigger} and by the runs poller for runs without `providerRunId`.
   */
  async resolveDispatchedRun(
    connection: DeploymentProviderConnection,
    request: DeploymentDispatchedRunRequest,
  ): Promise<DeploymentProviderRunSnapshot | null> {
    const repo = repositoryPath(request.repository);
    const workflow = workflowSegment(request.workflow);
    const since = request.dispatchedAt.toISOString().replace(/\.\d{3}Z$/, 'Z');
    const params = new URLSearchParams({
      event: 'workflow_dispatch',
      branch: request.ref,
      per_page: '10',
      created: `>=${since}`,
    });
    const res = await this.client.getJson<{ workflow_runs?: GitHubRun[] }>(
      connection,
      'resolve dispatched run',
      `${repo}/actions/workflows/${workflow}/runs?${params.toString()}`,
    );
    const candidates = (res?.workflow_runs ?? [])
      .filter((r) => {
        const created = parseDeploymentDate(r.created_at);

        return !created || created.getTime() >= request.dispatchedAt.getTime();
      })
      .sort(
        (a, b) =>
          (parseDeploymentDate(b.created_at)?.getTime() ?? 0) - (parseDeploymentDate(a.created_at)?.getTime() ?? 0),
      );

    return candidates.length ? toRunSnapshot(candidates[0]) : null;
  }

  async getRun(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentProviderRunSnapshot> {
    const run = await this.client.getJson<GitHubRun>(
      connection,
      'load run',
      `${repositoryPath(repository)}/actions/runs/${numericId(providerRunId)}`,
    );

    return toRunSnapshot(run);
  }

  async listRuns(
    connection: DeploymentProviderConnection,
    request: { repository: string; workflow: string | null; limit: number },
  ): Promise<DeploymentProviderRunSnapshot[]> {
    const repo = repositoryPath(request.repository);
    const perPage = Math.min(Math.max(1, Math.floor(request.limit) || 1), 100);
    const path = request.workflow
      ? `${repo}/actions/workflows/${workflowSegment(request.workflow)}/runs?per_page=${perPage}`
      : `${repo}/actions/runs?per_page=${perPage}`;
    const res = await this.client.getJson<{ workflow_runs?: GitHubRun[] }>(connection, 'list runs', path);

    return (res?.workflow_runs ?? []).map(toRunSnapshot);
  }

  async listJobs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentRunJobSummary[]> {
    const res = await this.client.getJson<{ jobs?: GitHubJob[] }>(
      connection,
      'list jobs',
      `${repositoryPath(repository)}/actions/runs/${numericId(providerRunId)}/jobs?per_page=100`,
    );

    return (res?.jobs ?? []).map(toJobSummary);
  }

  async getRunLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs> {
    // Run logs are a zip archive; concatenate the plain-text job logs instead.
    const jobs = (await this.listJobs(connection, repository, providerRunId)).slice(0, RUN_LOG_JOBS_MAX);
    const parts: Array<{ name: string; logs: string; truncated: boolean }> = [];

    for (const job of jobs) {
      const logs = await this.getJobLogs(connection, repository, providerRunId, job.id, maxBytes);

      parts.push({ name: job.name, logs: logs.logs, truncated: logs.truncated });
    }

    return joinDeploymentJobLogs(parts, maxBytes);
  }

  async getJobLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    _providerRunId: string,
    jobId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs> {
    const ctx = this.client.contextOf(connection, 'load job logs');
    // GitHub answers with a redirect to a signed download URL: followed explicitly (each hop SSRF-checked, credentials
    // dropped on cross-origin hops).
    const res = await deploymentFetch(
      `${apiBaseOf(connection)}${repositoryPath(repository)}/actions/jobs/${numericId(jobId, 'Job id')}/logs`,
      { headers: await this.client.headersOf(connection), followRedirects: true },
      ctx,
    );

    if (res.status === 404 || res.status === 410) {
      return { logs: '', truncated: false };
    }

    if (!res.ok) {
      throw deploymentProviderHttpError(res.status, await res.text().catch(() => ''), ctx);
    }

    const tail = await readDeploymentTextTail(res, maxBytes);

    return { logs: tail.text, truncated: tail.truncated };
  }

  async cancelRun(connection: DeploymentProviderConnection, repository: string, providerRunId: string): Promise<void> {
    await this.client.request(
      connection,
      `${repositoryPath(repository)}/actions/runs/${numericId(providerRunId)}/cancel`,
      this.client.contextOf(connection, 'cancel run'),
      { method: 'POST' },
    );
  }

  private safeMessage(error: unknown, connection: DeploymentProviderConnection): string {
    const raw = error instanceof HttpException ? error.message : 'GitHub: connection test failed';

    return sanitizeDeploymentProviderMessage(raw, [connection.secrets.token, connection.secrets.privateKey], 512);
  }
}
