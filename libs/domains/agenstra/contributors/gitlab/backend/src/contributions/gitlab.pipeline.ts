import {
  deploymentFetch,
  type DeploymentPipelineProvider,
  type DeploymentProviderConnection,
  deploymentProviderHttpError,
  type DeploymentProviderRunSnapshot,
  type DeploymentProviderTestResult,
  type DeploymentProviderTriggerRequest,
  deploymentRequestJson,
  joinDeploymentJobLogs,
  readDeploymentTextTail,
  sanitizeDeploymentProviderMessage,
} from '@forepath/agenstra/backend/util-contributor-host';
import type {
  ConnectionAuthType,
  DeploymentBranchSummary,
  DeploymentProviderWorkflowSummary,
  DeploymentRepositorySummary,
  DeploymentRunJobSummary,
  DeploymentRunLogs,
} from '@forepath/agenstra/shared/util-opencode-config';
import { HttpException } from '@nestjs/common';

import { GitLabClient } from '../clients/gitlab.client';
import { GITLAB_KEY, GITLAB_NAME } from '../constants/gitlab.constants';
import type { GitLabJob, GitLabPipelineRun, GitLabProject } from '../types/gitlab.types';
import { apiBaseOf, numericId, projectPath } from '../utils/gitlab-path.utils';
import { toJobSummary, toRunSnapshot } from '../utils/gitlab-run.utils';

const RUN_LOG_JOBS_MAX = 20;

/**
 * GitLab CI adapter (gitlab.com and self-managed; API at `{base}/api/v4`). Auth: `token` only (`PRIVATE-TOKEN`).
 * Repository = numeric project id or `group/project` path (URL-encoded as one segment).
 */
export class GitLabPipeline implements DeploymentPipelineProvider {
  readonly provider = GITLAB_KEY;
  readonly displayName = GITLAB_NAME;
  readonly icon = 'gitlab';
  readonly authTypes: readonly ConnectionAuthType[] = ['token'];

  constructor(private readonly client = new GitLabClient()) {}

  async testConnection(connection: DeploymentProviderConnection): Promise<DeploymentProviderTestResult> {
    try {
      const user = await this.client.getJson<{ username?: string }>(connection, 'test connection', '/user');

      return { ok: true, message: user?.username ? `Authenticated as ${user.username}` : 'Authenticated' };
    } catch (error) {
      const raw = error instanceof HttpException ? error.message : 'GitLab: connection test failed';

      return { ok: false, message: sanitizeDeploymentProviderMessage(raw, [connection.secrets.token], 512) };
    }
  }

  async listRepositories(
    connection: DeploymentProviderConnection,
    search?: string,
  ): Promise<DeploymentRepositorySummary[]> {
    const params = new URLSearchParams({
      membership: 'true',
      simple: 'true',
      per_page: '100',
      order_by: 'last_activity_at',
      archived: 'false',
    });
    const needle = search?.trim();

    if (needle) {
      params.set('search', needle);
      params.set('search_namespaces', 'true');
    }

    const projects =
      (await this.client.getJson<GitLabProject[]>(connection, 'list projects', `/projects?${params.toString()}`)) ?? [];

    return projects.map((p) => ({
      id: String(p.id),
      name: p.name,
      fullName: p.path_with_namespace,
      defaultBranch: p.default_branch ?? null,
      url: p.web_url ?? null,
      // `simple=true` omits visibility; treat unknown as private.
      private: p.visibility !== 'public',
    }));
  }

  async listBranches(connection: DeploymentProviderConnection, repository: string): Promise<DeploymentBranchSummary[]> {
    const project = projectPath(repository);
    const info = await this.client.getJson<{ default_branch?: string }>(connection, 'load project', project);
    const branches =
      (await this.client.getJson<Array<{ name: string; default?: boolean; commit?: { id?: string } }>>(
        connection,
        'list branches',
        `${project}/repository/branches?per_page=100`,
      )) ?? [];

    return branches.map((b) => ({
      name: b.name,
      sha: b.commit?.id ?? null,
      default: b.default ?? b.name === info?.default_branch,
    }));
  }

  /** GitLab has one pipeline definition per project (`.gitlab-ci.yml`). */
  async listWorkflows(): Promise<DeploymentProviderWorkflowSummary[]> {
    return [];
  }

  async trigger(
    connection: DeploymentProviderConnection,
    request: DeploymentProviderTriggerRequest,
  ): Promise<DeploymentProviderRunSnapshot> {
    const ctx = this.client.contextOf(connection, 'create pipeline');
    const variables = Object.entries(request.inputs ?? {}).map(([key, value]) => ({
      key,
      value: String(value),
      variable_type: 'env_var',
    }));
    const pipeline = await deploymentRequestJson<GitLabPipelineRun>(
      `${apiBaseOf(connection)}${projectPath(request.repository)}/pipeline`,
      {
        method: 'POST',
        headers: { ...this.client.headersOf(connection), 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: request.ref, variables }),
      },
      ctx,
    );

    return toRunSnapshot(pipeline);
  }

  async getRun(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentProviderRunSnapshot> {
    const pipeline = await this.client.getJson<GitLabPipelineRun>(
      connection,
      'load pipeline',
      `${projectPath(repository)}/pipelines/${numericId(providerRunId, 'Pipeline id')}`,
    );

    return toRunSnapshot(pipeline);
  }

  async listRuns(
    connection: DeploymentProviderConnection,
    request: { repository: string; workflow: string | null; limit: number },
  ): Promise<DeploymentProviderRunSnapshot[]> {
    const perPage = Math.min(Math.max(1, Math.floor(request.limit) || 1), 100);
    const pipelines =
      (await this.client.getJson<GitLabPipelineRun[]>(
        connection,
        'list pipelines',
        `${projectPath(request.repository)}/pipelines?per_page=${perPage}&order_by=id&sort=desc`,
      )) ?? [];

    return pipelines.map(toRunSnapshot);
  }

  async listJobs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentRunJobSummary[]> {
    const jobs =
      (await this.client.getJson<GitLabJob[]>(
        connection,
        'list jobs',
        `${projectPath(repository)}/pipelines/${numericId(providerRunId, 'Pipeline id')}/jobs?per_page=100`,
      )) ?? [];

    return jobs
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(toJobSummary);
  }

  async getRunLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs> {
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
    const res = await deploymentFetch(
      `${apiBaseOf(connection)}${projectPath(repository)}/jobs/${numericId(jobId, 'Job id')}/trace`,
      { headers: this.client.headersOf(connection), followRedirects: true },
      ctx,
    );

    if (res.status === 404) {
      return { logs: '', truncated: false };
    }

    if (!res.ok) {
      throw deploymentProviderHttpError(res.status, await res.text().catch(() => ''), ctx);
    }

    const tail = await readDeploymentTextTail(res, maxBytes);

    return { logs: tail.text, truncated: tail.truncated };
  }

  async cancelRun(connection: DeploymentProviderConnection, repository: string, providerRunId: string): Promise<void> {
    await this.client.send(
      connection,
      'cancel pipeline',
      `${projectPath(repository)}/pipelines/${numericId(providerRunId, 'Pipeline id')}/cancel`,
      { method: 'POST' },
    );
  }
}
