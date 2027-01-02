import type { ContainerProjectOwner } from '@decabill/container-manager-api';
import {
  BadRequestException,
  ConflictException,
  type HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  CONTAINER_COMPOSE_BUSY_CODE,
  CONTAINER_COMPOSE_TOO_COMPLEX_CODE,
  CONTAINER_COMPOSE_TOO_LARGE_CODE,
  CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
  CONTAINER_OWNER_MODULE_PATTERN,
  CONTAINER_OWNER_REF_PATTERN,
} from '../../constants/container-manager.constants';
import type { ContainerManagerOwnerDto } from '../../dto/container-manager.dto';
import type { ContainerComposeProjectEntity } from '../../entities/container-compose-project.entity';

import { ComposeDocumentError } from './compose-document-error.utils';
import { assertComposeFileSizes, isComposeProjectName } from './compose-projects.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';
import { ComposeUnavailableError } from './compose-unavailable-error.utils';
import { projectTakenText } from './project-owner-scripts.utils';

const MAX_ERROR_CHARS = 2_000;

/** Problems of the file are the customer's to solve; null: another error. */
export function composeFileException(error: unknown): HttpException | null {
  if (error instanceof ComposeUnavailableError) {
    return new ServiceUnavailableException({ message: error.message, code: CONTAINER_COMPOSE_BUSY_CODE });
  }

  if (error instanceof ComposeTooLargeError) {
    return new BadRequestException({ message: error.message, code: CONTAINER_COMPOSE_TOO_LARGE_CODE });
  }

  if (error instanceof ComposeTooComplexError) {
    return new BadRequestException({ message: error.message, code: CONTAINER_COMPOSE_TOO_COMPLEX_CODE });
  }

  return error instanceof ComposeDocumentError ? new BadRequestException(error.message) : null;
}

export function isNameTaken(name: string): ConflictException {
  return new ConflictException(projectTakenText(name));
}

export function isProjectOwnedBy(stored: ContainerComposeProjectEntity | null, owner: ContainerProjectOwner): boolean {
  return !!stored && stored.ownerModule === owner.module && stored.ownerRef === owner.ref;
}

export function ownedProjectError(owner: ContainerManagerOwnerDto): ConflictException {
  return new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code: CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
    message: `Managed by ${owner.label}`,
    owner,
  });
}

export function assertProjectName(name: string): string {
  const trimmed = (name ?? '').trim();

  if (!isComposeProjectName(trimmed)) {
    throw new BadRequestException(
      'The project name may use lower-case letters, digits, "-" and "_" (up to 63 characters, starting with a letter or digit)',
    );
  }

  return trimmed;
}

export async function assertComposeFiles(input: {
  composeYaml?: string;
  env?: string;
}): Promise<{ composeYaml: string; env: string }> {
  const composeYaml = input.composeYaml ?? '';
  const env = input.env ?? '';

  if (!composeYaml.trim()) {
    throw new BadRequestException('The compose file is empty');
  }

  await withFileErrors(() => assertComposeFileSizes({ composeYaml, env }));

  return { composeYaml, env };
}

export function assertProjectOwner(owner: ContainerProjectOwner): ContainerProjectOwner {
  if (
    !CONTAINER_OWNER_MODULE_PATTERN.test(owner?.module ?? '') ||
    owner.module === 'container-manager' ||
    !CONTAINER_OWNER_REF_PATTERN.test(owner?.ref ?? '')
  ) {
    throw new BadRequestException('Invalid compose project owner');
  }

  return owner;
}

export function projectNotFound(name: string): NotFoundException {
  return new NotFoundException(`Compose project ${name} not found on this host`);
}

/** Problems of the file are the customer's to solve. */
export async function withFileErrors<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    throw composeFileException(error) ?? error;
  }
}

/** Docker's own explanation (validation errors, pull failures), trimmed; never host paths beyond what it prints. */
export function composeErrorReason(stderr: string | undefined, fallback: string): string {
  const text = (stderr ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    // Validation runs on a temporary copy: show the file name, not the temporary directory.
    .replace(/\/tmp\/tmp\.[A-Za-z0-9]+\//g, '')
    .slice(-MAX_ERROR_CHARS);

  return text || fallback;
}
