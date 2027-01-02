import {
  type DeploymentProviderConnection,
  encodeDeploymentPathSegment,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { GITLAB_DEFAULT_BASE } from '../constants/gitlab.constants';

export function apiBaseOf(connection: DeploymentProviderConnection): string {
  const base = (connection.baseUrl ?? GITLAB_DEFAULT_BASE).replace(/\/+$/, '');

  return base.endsWith('/api/v4') ? base : `${base}/api/v4`;
}

/** `/projects/{id}`: numeric id or URL-encoded `group/project` path. */
export function projectPath(repository: string): string {
  const value = (repository ?? '').trim();

  if (/^\d{1,20}$/.test(value)) {
    return `/projects/${value}`;
  }

  if (!/^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)+$/.test(value) || value.split('/').some((s) => s === '.' || s === '..')) {
    throw new BadRequestException('GitLab repository must be a project id or a group/project path');
  }

  return `/projects/${encodeDeploymentPathSegment(value, 'Repository')}`;
}

export function numericId(value: string, label: string): string {
  if (!/^\d{1,20}$/.test((value ?? '').trim())) {
    throw new BadRequestException(`${label} is invalid`);
  }

  return value.trim();
}
