import { encodeDeploymentPathSegment } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { JENKINS_QUEUE_PREFIX } from '../constants/jenkins.constants';

/** `a/b` → `/job/a/job/b` (each segment URL-encoded). */
export function jobPath(fullName: string): string {
  const value = (fullName ?? '').trim();

  if (!value || value.length > 512) {
    throw new BadRequestException('Jenkins job name is invalid');
  }

  return value
    .split('/')
    .map((segment) => `/job/${encodeDeploymentPathSegment(segment, 'Jenkins job name')}`)
    .join('');
}

/** `child` is the raw Jenkins child job name (already URL-encoded by Jenkins for multibranch branches). */
export function buildPath(repoPath: string, child: string | null, number: number): string {
  const childPath = child ? `/job/${encodeDeploymentPathSegment(child, 'Jenkins branch job')}` : '';

  return `${repoPath}${childPath}/${number}`;
}

export function queueIdOf(providerRunId: string): string | null {
  const value = (providerRunId ?? '').trim();

  if (!value.startsWith(JENKINS_QUEUE_PREFIX)) {
    return null;
  }

  const id = value.slice(JENKINS_QUEUE_PREFIX.length);

  if (!/^\d{1,20}$/.test(id)) {
    throw new BadRequestException('Run id is invalid');
  }

  return id;
}

export function parseBuildId(providerRunId: string): { child: string | null; number: number } {
  const value = (providerRunId ?? '').trim();
  const slash = value.lastIndexOf('/');
  const child = slash >= 0 ? value.slice(0, slash) : null;
  const numberPart = slash >= 0 ? value.slice(slash + 1) : value;

  if (!/^\d{1,12}$/.test(numberPart) || (child !== null && (!child || child.includes('/')))) {
    throw new BadRequestException('Run id is invalid');
  }

  return { child, number: Number(numberPart) };
}

/** Child job name when the queue task is a branch job below the repository job (multibranch). */
export function childFromTaskUrl(repository: string, taskUrl: string | undefined): string | null {
  if (!taskUrl) {
    return null;
  }

  let path: string;

  try {
    path = new URL(taskUrl).pathname;
  } catch {
    return null;
  }

  const segments = path
    .split('/')
    .filter(Boolean)
    .filter((_, i, arr) => i > 0 && arr[i - 1] === 'job')
    .map((s) => decodeJobName(s));
  const repoSegments = repository.trim().split('/');

  if (segments.length === repoSegments.length + 1 && repoSegments.every((s, i) => segments[i] === s)) {
    return segments[segments.length - 1];
  }

  return null;
}

/** Jenkins encodes the names of branch jobs; anything else stays as it is. */
export function decodeJobName(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
