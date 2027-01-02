import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { Test } from '@nestjs/testing';

import { DocumentsRepository } from '../repositories/documents.repository';

import { DocumentsLiveAccess } from './documents-live.access';

describe('DocumentsLiveAccess', () => {
  const listCustomersWhoSee = jest.fn();
  let access: DocumentsLiveAccess;
  const viewer = (role: string, scopes?: string[]): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles: [role],
    usesToken: scopes !== undefined,
    hasScope: (scope) => scopes === undefined || scopes.includes(scope),
  });

  beforeAll(async () => {
    const area = {
      module: class DocumentsArea {},
      providers: [{ provide: DocumentsRepository, useValue: { listCustomersWhoSee } }],
    };
    const rules = { module: class LiveRules {}, providers: [DocumentsLiveAccess] };
    const moduleRef = await Test.createTestingModule({ imports: [area, rules] }).compile();

    access = moduleRef.get(DocumentsLiveAccess, { strict: false });
  });

  it.each([
    ['admin', undefined, true],
    ['manager', undefined, true],
    ['user', undefined, false],
    ['admin', ['documents:read'], false],
    ['admin', ['documents:read', 'documents:admin'], true],
  ])('for the role %s with the token scopes %j answers %s', (role, scopes, expected) => {
    expect(access.canReadAll(viewer(role, scopes))).toBe(expected);
  });

  it('tells customers about the documents that they see', async () => {
    const readers = new Map([['d1', ['u1']]]);

    listCustomersWhoSee.mockResolvedValue(readers);

    await expect(access.readersOf(['d1', 'd2'])).resolves.toBe(readers);
    expect(listCustomersWhoSee).toHaveBeenCalledWith(['d1', 'd2']);
  });
});
