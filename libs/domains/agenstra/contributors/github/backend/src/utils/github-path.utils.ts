import {
  type DeploymentProviderConnection,
  encodeDeploymentPathSegment,
} from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { GITHUB_DEFAULT_API } from '../constants/github.constants';

export function apiBaseOf(connection: DeploymentProviderConnection): string {
  return (connection.baseUrl ?? GITHUB_DEFAULT_API).replace(/\/+$/, '');
}

export function repositoryPath(repository: string): string {
  const parts = (repository ?? '').trim().split('/');

  if (parts.length !== 2 || !/^[A-Za-z0-9_.-]+$/.test(parts[0]) || !/^[A-Za-z0-9_.-]+$/.test(parts[1])) {
    throw new BadRequestException('GitHub repository must be in the form owner/repo');
  }

  return `/repos/${encodeDeploymentPathSegment(parts[0], 'Repository owner')}/${encodeDeploymentPathSegment(parts[1], 'Repository')}`;
}

/** Workflow id or file name; a repository path (`.github/workflows/x.yml`) is reduced to its file name. */
export function workflowSegment(workflow: string): string {
  const value = (workflow ?? '').trim();
  const name = value.includes('/') ? value.slice(value.lastIndexOf('/') + 1) : value;

  return encodeDeploymentPathSegment(name, 'Workflow');
}

export function numericId(value: string, label = 'Run id'): string {
  if (!/^\d{1,20}$/.test((value ?? '').trim())) {
    throw new BadRequestException(`${label} is invalid`);
  }

  return value.trim();
}
