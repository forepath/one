import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';

import { ComposeDocumentError } from './compose-document-error.utils';
import {
  assertComposeFiles,
  assertProjectName,
  assertProjectOwner,
  composeErrorReason,
  composeFileException,
  isNameTaken,
  isProjectOwnedBy,
  ownedProjectError,
  projectNotFound,
  withFileErrors,
} from './compose-project-checks.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';
import { ComposeUnavailableError } from './compose-unavailable-error.utils';

describe('compose-project-checks.utils', () => {
  const owner = { module: 'application-store', ref: 'inst-1' };

  it('answers with what the customer can do about a file', () => {
    const codeOf = (error: Error) =>
      (composeFileException(error)?.getResponse() as { code?: string } | undefined)?.code;

    expect(codeOf(new ComposeTooLargeError())).toBe('CONTAINER_COMPOSE_TOO_LARGE');
    expect(codeOf(new ComposeTooComplexError())).toBe('CONTAINER_COMPOSE_TOO_COMPLEX');
    expect(composeFileException(new ComposeUnavailableError())).toBeInstanceOf(ServiceUnavailableException);
    expect(composeFileException(new ComposeDocumentError('broken'))?.message).toBe('broken');
    expect(composeFileException(new Error('ssh down'))).toBeNull();
  });

  it('leaves errors alone that are not about the file', async () => {
    const error = new Error('ssh down');

    await expect(
      withFileErrors(() => {
        throw error;
      }),
    ).rejects.toBe(error);
    await expect(
      withFileErrors(async () => {
        throw new ComposeDocumentError('broken');
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(withFileErrors(() => 'done')).resolves.toBe('done');
  });

  it('accepts names of Docker only', () => {
    expect(assertProjectName(' shop ')).toBe('shop');
    expect(() => assertProjectName('../etc')).toThrow(BadRequestException);
  });

  it('needs a file, variables are optional', async () => {
    await expect(assertComposeFiles({ composeYaml: 'services: {}' })).resolves.toEqual({
      composeYaml: 'services: {}',
      env: '',
    });
    await expect(assertComposeFiles({ composeYaml: '  ' })).rejects.toThrow('The compose file is empty');
  });

  it('checks owners, and never takes Containers itself for one', () => {
    expect(assertProjectOwner(owner)).toBe(owner);

    for (const bad of [
      { module: 'container-manager', ref: 'x' },
      { module: 'Bad Module', ref: 'x' },
      { module: 'application-store', ref: '../x' },
    ]) {
      expect(() => assertProjectOwner(bad)).toThrow('Invalid compose project owner');
    }
  });

  it('compares add-on and reference of a record', () => {
    expect(isProjectOwnedBy({ ownerModule: owner.module, ownerRef: 'inst-1' } as never, owner)).toBe(true);
    expect(isProjectOwnedBy({ ownerModule: owner.module, ownerRef: 'inst-2' } as never, owner)).toBe(false);
    expect(isProjectOwnedBy(null, owner)).toBe(false);
  });

  it('names the add-on that manages a project', () => {
    expect(ownedProjectError({ module: owner.module, label: 'Application Store' }).getResponse()).toMatchObject({
      code: 'CONTAINER_MANAGER_OWNED_BY_MODULE',
      message: 'Managed by Application Store',
    });
    expect(isNameTaken('shop').message).toContain('shop');
    expect(projectNotFound('shop').message).toBe('Compose project shop not found on this host');
  });

  it('shows the explanation of Docker without temporary folders', () => {
    expect(composeErrorReason('\n  /tmp/tmp.aB3/compose.yaml: invalid \n', 'x')).toBe('compose.yaml: invalid');
    expect(composeErrorReason(undefined, 'It failed')).toBe('It failed');
    expect(composeErrorReason('a'.repeat(5_000), 'x')).toHaveLength(2_000);
  });
});
