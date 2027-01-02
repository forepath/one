import {
  type DeploymentProviderRunSnapshot,
  parseDeploymentDate,
} from '@forepath/agenstra/backend/util-contributor-host';
import type { DeploymentRunConclusion, DeploymentRunStatus } from '@forepath/agenstra/shared/util-opencode-config';
import { BadGatewayException } from '@nestjs/common';

import type { JenkinsBuild } from '../types/jenkins.types';

import { decodeJobName } from './jenkins-path.utils';

export function isMultiBranch(cls: string | undefined): boolean {
  return Boolean(cls && /MultiBranchProject|OrganizationFolder/.test(cls));
}

export function mapJenkinsBuildStatus(build: Pick<JenkinsBuild, 'building' | 'result'>): {
  status: DeploymentRunStatus;
  conclusion: DeploymentRunConclusion | null;
} {
  if (build.building) {
    return { status: 'in_progress', conclusion: null };
  }

  switch ((build.result ?? '').toUpperCase()) {
    case 'SUCCESS':
      return { status: 'completed', conclusion: 'success' };
    case 'FAILURE':
    case 'UNSTABLE':
      return { status: 'completed', conclusion: 'failure' };
    case 'ABORTED':
      return { status: 'completed', conclusion: 'cancelled' };
    case 'NOT_BUILT':
      return { status: 'completed', conclusion: 'skipped' };
    case '':
      return { status: 'queued', conclusion: null };
    default:
      return { status: 'completed', conclusion: 'neutral' };
  }
}

export function toRunSnapshot(build: JenkinsBuild, child: string | null): DeploymentProviderRunSnapshot {
  if (!build || typeof build.number !== 'number') {
    throw new BadGatewayException('Jenkins: failed to load build (unexpected response)');
  }

  const mapped = mapJenkinsBuildStatus(build);
  const startedAt = parseDeploymentDate(build.timestamp ?? null);
  const completedAt =
    mapped.status === 'completed' && startedAt
      ? new Date(startedAt.getTime() + Math.max(0, build.duration ?? 0))
      : null;
  const sha = (build.actions ?? []).find((a) => a?.lastBuiltRevision?.SHA1)?.lastBuiltRevision?.SHA1 ?? null;

  return {
    providerRunId: child ? `${child}/${build.number}` : String(build.number),
    name: build.fullDisplayName || build.displayName || `#${build.number}`,
    status: mapped.status,
    conclusion: mapped.conclusion,
    ref: child ? decodeJobName(child) : null,
    sha,
    url: build.url ?? null,
    startedAt,
    completedAt,
  };
}
