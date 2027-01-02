import { DocumentPartyKind } from '@decabill/documents-api';
import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

import { AdminDocumentSigningController } from './admin-document-signing.controller';

describe('AdminDocumentSigningController', () => {
  const signing = {
    session: jest.fn(async () => ({})),
    content: jest.fn(async () => ({ number: 'DOC-1', pdf: Buffer.from('%PDF') })),
    requestCode: jest.fn(),
    confirm: jest.fn(),
    sign: jest.fn(),
    decline: jest.fn(),
    paperUpload: jest.fn(),
  };
  const paper = { employeeUpload: jest.fn() };
  const controller = new AdminDocumentSigningController(signing as never, paper as never);
  const requestOf = (role: UserRole) => ({ user: { id: 'user-1', roles: [role] }, ip: '203.0.113.7' }) as never;
  const meta = { ipAddress: '203.0.113.7', userAgent: null };
  const signer = { userId: 'user-1', sid: undefined, kind: DocumentPartyKind.EMPLOYEE };
  const dto = {} as never;

  beforeEach(() => jest.clearAllMocks());

  it('lets administrators and managers sign their own requests', async () => {
    const request = requestOf(UserRole.MANAGER);

    await controller.session('d1', request);
    await controller.requestCode('d1', request);
    await controller.confirm('d1', dto, request);
    await controller.sign('d1', dto, requestOf(UserRole.ADMIN));
    await controller.decline('d1', dto, request);
    await controller.paperOwn('d1', undefined, dto, request);

    expect(signing.session).toHaveBeenCalledWith('d1', signer, meta);
    expect(signing.requestCode).toHaveBeenCalledWith('d1', signer, meta);
    expect(signing.confirm).toHaveBeenCalledWith('d1', signer, dto, meta);
    expect(signing.sign).toHaveBeenCalledWith('d1', signer, dto, meta);
    expect(signing.decline).toHaveBeenCalledWith('d1', signer, dto, meta);
    expect(signing.paperUpload).toHaveBeenCalledWith('d1', signer, undefined, dto, meta);
    expect((await controller.content('d1', request)).getHeaders().disposition).toBe('inline; filename="DOC-1.pdf"');
  });

  it('refuses customers on every route for employees', async () => {
    const request = requestOf(UserRole.USER);
    const calls = [
      controller.session('d1', request),
      controller.content('d1', request),
      controller.requestCode('d1', request),
      controller.confirm('d1', dto, request),
      controller.sign('d1', dto, request),
      controller.decline('d1', dto, request),
      controller.paperOwn('d1', undefined, dto, request),
    ];

    for (const call of calls) await expect(call).rejects.toBeInstanceOf(ForbiddenException);

    for (const method of Object.values(signing)) expect(method).not.toHaveBeenCalled();
  });

  it('records who uploaded a paper for somebody else', async () => {
    await controller.paperForParty('d1', 'p1', undefined, dto, requestOf(UserRole.MANAGER));

    expect(paper.employeeUpload).toHaveBeenCalledWith({
      documentId: 'd1',
      partyId: 'p1',
      uploaderUserId: 'user-1',
      files: undefined,
      dto,
      meta,
    });
  });
});
