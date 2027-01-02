import {
  type DeploymentPipelineProvider,
  type DeploymentProviderConnection,
  type DeploymentProviderRunSnapshot,
  type DeploymentProviderTestResult,
  type DeploymentProviderTriggerRequest,
  type DeploymentRequestInit,
  encodeDeploymentPathSegment,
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
import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';

import { JenkinsClient } from '../clients/jenkins.client';
import {
  JENKINS_BUILD_TREE,
  JENKINS_CONSOLE_JOB_ID,
  JENKINS_KEY,
  JENKINS_NAME,
  JENKINS_QUEUE_PREFIX,
} from '../constants/jenkins.constants';
import type { JenkinsBuild, JenkinsJobNode, JenkinsQueueItem } from '../types/jenkins.types';
import { isMultiBranch, toRunSnapshot } from '../utils/jenkins-build.utils';
import {
  buildPath,
  childFromTaskUrl,
  decodeJobName,
  jobPath,
  parseBuildId,
  queueIdOf,
} from '../utils/jenkins-path.utils';

/** Max jobs returned by {@link JenkinsPipeline.listRepositories} (folder recursion is bounded too). */
const JENKINS_JOBS_MAX = 500;
const JENKINS_FOLDER_DEPTH = 4;

/**
 * Jenkins adapter. Repository = job full name (`folder/job`, multibranch project → branches are its child jobs).
 * `providerRunId`: `queue:{id}` until the queue item has an executable, then `{buildNumber}` (or
 * `{branchJob}/{buildNumber}` for multibranch projects). Auth: `username` + API token (HTTP Basic, CSRF-crumb exempt).
 */
export class JenkinsPipeline implements DeploymentPipelineProvider {
  readonly provider = JENKINS_KEY;
  readonly displayName = JENKINS_NAME;
  readonly authTypes: readonly ConnectionAuthType[] = ['token'];
  readonly requiresBaseUrl = true;
  readonly requiresUsername = true;

  constructor(private readonly client = new JenkinsClient()) {}

  async testConnection(connection: DeploymentProviderConnection): Promise<DeploymentProviderTestResult> {
    try {
      const me = await this.client.getJson<{ id?: string; fullName?: string }>(
        connection,
        'test connection',
        '/me/api/json?tree=id,fullName',
      );

      return { ok: true, message: `Authenticated as ${me?.fullName || me?.id || connection.username}` };
    } catch (error) {
      const raw = error instanceof HttpException ? error.message : 'Jenkins: connection test failed';

      return { ok: false, message: sanitizeDeploymentProviderMessage(raw, [connection.secrets.token], 512) };
    }
  }

  async listRepositories(
    connection: DeploymentProviderConnection,
    search?: string,
  ): Promise<DeploymentRepositorySummary[]> {
    const fields = 'name,fullName,url,_class';
    let tree = fields;

    for (let i = 0; i < JENKINS_FOLDER_DEPTH; i++) {
      tree = `${fields},jobs[${tree}]`;
    }

    const root = await this.client.getJson<JenkinsJobNode>(
      connection,
      'list jobs',
      `/api/json?tree=${encodeURIComponent(`jobs[${tree}]`)}`,
    );
    const out: DeploymentRepositorySummary[] = [];
    const needle = search?.trim().toLowerCase();
    const visit = (nodes: JenkinsJobNode[] | undefined): void => {
      for (const node of nodes ?? []) {
        if (out.length >= JENKINS_JOBS_MAX) {
          return;
        }

        const fullName = node.fullName ?? node.name;

        if (!fullName) {
          continue;
        }

        if (!isMultiBranch(node._class) && Array.isArray(node.jobs)) {
          visit(node.jobs);
          continue;
        }

        if (needle && !fullName.toLowerCase().includes(needle)) {
          continue;
        }

        out.push({
          id: fullName,
          name: node.name ?? fullName,
          fullName,
          defaultBranch: null,
          url: node.url ?? null,
          private: true,
        });
      }
    };

    visit(root?.jobs);

    return out;
  }

  /** Branches exist only for multibranch projects (their child jobs); other jobs return `[]`. */
  async listBranches(connection: DeploymentProviderConnection, repository: string): Promise<DeploymentBranchSummary[]> {
    const job = await this.client.getJson<JenkinsJobNode>(
      connection,
      'load job',
      `${jobPath(repository)}/api/json?tree=${encodeURIComponent('_class,jobs[name,_class]')}`,
    );

    if (!isMultiBranch(job?._class)) {
      return [];
    }

    return (job?.jobs ?? [])
      .filter((j) => j.name)
      .map((j) => {
        const name = decodeJobName(j.name as string);

        return { name, sha: null, default: name === 'main' || name === 'master' };
      });
  }

  async listWorkflows(): Promise<DeploymentProviderWorkflowSummary[]> {
    return [];
  }

  async trigger(
    connection: DeploymentProviderConnection,
    request: DeploymentProviderTriggerRequest,
  ): Promise<DeploymentProviderRunSnapshot> {
    const repoPath = jobPath(request.repository);
    const job = await this.client.getJson<{
      _class?: string;
      buildable?: boolean;
      property?: Array<{ parameterDefinitions?: Array<{ name: string }> } | null>;
    }>(
      connection,
      'load job',
      `${repoPath}/api/json?tree=${encodeURIComponent('_class,buildable,property[parameterDefinitions[name]]')}`,
    );
    let targetPath = repoPath;
    let params = (job?.property ?? []).flatMap((p) => p?.parameterDefinitions ?? []);

    if (isMultiBranch(job?._class)) {
      if (!request.ref) {
        throw new BadRequestException('Jenkins multibranch jobs require a branch');
      }

      // Branch jobs are named after the branch with `%` and `/` escaped (`feature%2Fx`); the URL encodes that name.
      const branchJobName = request.ref.replace(/%/g, '%25').replace(/\//g, '%2F');

      targetPath = `${repoPath}/job/${encodeDeploymentPathSegment(branchJobName, 'Branch')}`;

      const branchJob = await this.client.getJson<{
        property?: Array<{ parameterDefinitions?: Array<{ name: string }> } | null>;
      }>(
        connection,
        'load branch job',
        `${targetPath}/api/json?tree=${encodeURIComponent('property[parameterDefinitions[name]]')}`,
      );

      params = (branchJob?.property ?? []).flatMap((p) => p?.parameterDefinitions ?? []);
    }

    const inputs = request.inputs ?? {};
    const parameterized = params.length > 0;

    if (!parameterized && Object.keys(inputs).length > 0) {
      throw new BadRequestException('Jenkins job is not parameterized; remove the inputs');
    }

    const init: DeploymentRequestInit = { method: 'POST', redirect: 'manual' };

    if (parameterized) {
      const form = new URLSearchParams();

      for (const [k, v] of Object.entries(inputs)) {
        form.set(k, String(v));
      }

      init.body = form.toString();
      init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
    }

    const res = await this.client.send(
      connection,
      'trigger build',
      `${targetPath}/${parameterized ? 'buildWithParameters' : 'build'}`,
      init,
    );
    const location = res.headers.get('location') ?? '';
    const match = /\/queue\/item\/(\d+)/.exec(location);

    return {
      providerRunId: match ? `${JENKINS_QUEUE_PREFIX}${match[1]}` : null,
      name: null,
      status: 'queued',
      conclusion: null,
      ref: request.ref || null,
      sha: null,
      url: null,
      startedAt: null,
      completedAt: null,
    };
  }

  async getRun(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentProviderRunSnapshot> {
    const repoPath = jobPath(repository);
    const queueId = queueIdOf(providerRunId);

    if (queueId) {
      const item = await this.client.getJson<JenkinsQueueItem>(
        connection,
        'load queue item',
        `/queue/item/${queueId}/api/json`,
      );

      if (item?.executable?.number) {
        const child = childFromTaskUrl(repository, item.task?.url);
        const build = await this.loadBuild(connection, buildPath(repoPath, child, item.executable.number));

        return toRunSnapshot(build, child);
      }

      return {
        providerRunId,
        name: null,
        status: item?.cancelled ? 'completed' : 'queued',
        conclusion: item?.cancelled ? 'cancelled' : null,
        ref: null,
        sha: null,
        url: null,
        startedAt: null,
        completedAt: null,
      };
    }

    const { child, number } = parseBuildId(providerRunId);

    return toRunSnapshot(await this.loadBuild(connection, buildPath(repoPath, child, number)), child);
  }

  async listRuns(
    connection: DeploymentProviderConnection,
    request: { repository: string; workflow: string | null; limit: number },
  ): Promise<DeploymentProviderRunSnapshot[]> {
    const limit = Math.min(Math.max(1, Math.floor(request.limit) || 1), 100);
    const job = await this.client.getJson<{
      _class?: string;
      builds?: JenkinsBuild[];
      jobs?: Array<{ name?: string; builds?: JenkinsBuild[] }>;
    }>(
      connection,
      'list builds',
      `${jobPath(request.repository)}/api/json?tree=${encodeURIComponent(
        `_class,builds[${JENKINS_BUILD_TREE}]{0,${limit}},jobs[name,builds[${JENKINS_BUILD_TREE}]{0,${limit}}]`,
      )}`,
    );

    if (isMultiBranch(job?._class)) {
      return (job?.jobs ?? [])
        .flatMap((j) => (j.name ? (j.builds ?? []).map((b) => toRunSnapshot(b, j.name as string)) : []))
        .sort((a, b) => (b.startedAt?.getTime() ?? 0) - (a.startedAt?.getTime() ?? 0))
        .slice(0, limit);
    }

    return (job?.builds ?? []).slice(0, limit).map((b) => toRunSnapshot(b, null));
  }

  /** Jenkins builds have a single console log; exposed as one pseudo job (`console`). */
  async listJobs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentRunJobSummary[]> {
    const run = await this.getRun(connection, repository, providerRunId);

    if (!run.providerRunId || queueIdOf(run.providerRunId)) {
      return [];
    }

    return [
      {
        id: JENKINS_CONSOLE_JOB_ID,
        name: run.name ?? 'Console',
        status: run.status,
        conclusion: run.conclusion,
        startedAt: run.startedAt?.toISOString() ?? null,
        completedAt: run.completedAt?.toISOString() ?? null,
        url: run.url ? `${run.url.replace(/\/+$/, '')}/console` : null,
      },
    ];
  }

  async getRunLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs> {
    let buildId = providerRunId;

    if (queueIdOf(providerRunId)) {
      const run = await this.getRun(connection, repository, providerRunId);

      if (!run.providerRunId || queueIdOf(run.providerRunId)) {
        return { logs: '', truncated: false };
      }

      buildId = run.providerRunId;
    }

    const { child, number } = parseBuildId(buildId);
    const res = await this.client.send(
      connection,
      'load console log',
      `${buildPath(jobPath(repository), child, number)}/consoleText`,
      {},
    );
    const tail = await readDeploymentTextTail(res, maxBytes);

    return { logs: tail.text, truncated: tail.truncated };
  }

  async getJobLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
    jobId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs> {
    if (jobId !== JENKINS_CONSOLE_JOB_ID) {
      throw new NotFoundException('Job not found');
    }

    return await this.getRunLogs(connection, repository, providerRunId, maxBytes);
  }

  async cancelRun(connection: DeploymentProviderConnection, repository: string, providerRunId: string): Promise<void> {
    const repoPath = jobPath(repository);
    const queueId = queueIdOf(providerRunId);

    if (queueId) {
      const item = await this.client.getJson<JenkinsQueueItem>(
        connection,
        'load queue item',
        `/queue/item/${queueId}/api/json`,
      );

      if (!item?.executable?.number) {
        await this.client.send(connection, 'cancel queue item', `/queue/cancelItem?id=${queueId}`, {
          method: 'POST',
          redirect: 'manual',
        });

        return;
      }

      const child = childFromTaskUrl(repository, item.task?.url);

      await this.client.send(connection, 'stop build', `${buildPath(repoPath, child, item.executable.number)}/stop`, {
        method: 'POST',
        redirect: 'manual',
      });

      return;
    }

    const { child, number } = parseBuildId(providerRunId);

    await this.client.send(connection, 'stop build', `${buildPath(repoPath, child, number)}/stop`, {
      method: 'POST',
      redirect: 'manual',
    });
  }

  private async loadBuild(connection: DeploymentProviderConnection, buildPath: string): Promise<JenkinsBuild> {
    return await this.client.getJson<JenkinsBuild>(
      connection,
      'load build',
      `${buildPath}/api/json?tree=${encodeURIComponent(JENKINS_BUILD_TREE)}`,
    );
  }
}
