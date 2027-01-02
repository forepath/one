import { DocumentBlockType, DocumentEventType, DocumentPartyKind } from '@decabill/documents-api';

import { DocumentProtocolDetailsService } from './document-protocol-details.service';

describe('DocumentProtocolDetailsService', () => {
  const documents = { findTemplateVersion: jest.fn(), listBuildingBlocks: jest.fn() };
  const at = new Date('2026-12-20T10:00:00.000Z');
  const events = {
    listForDocument: async () => [
      { type: DocumentEventType.SIGNED, createdAt: at, partyId: 'p1', ipAddress: '203.0.113.7' },
      { type: DocumentEventType.SENT, createdAt: at, partyId: null },
    ],
  };
  const service = new DocumentProtocolDetailsService(
    documents as never,
    events as never,
    { findByIdForTenant: async (id: string) => (id === 'staff' ? { email: 'staff@example.com' } : null) } as never,
    { findByUserId: async () => ({ customerNumber: 'C-1' }) } as never,
    { findByUserId: async () => ({ employeeNumber: 'E-1' }) } as never,
  );
  const block = (buildingBlockId: string, version?: number) => ({
    type: DocumentBlockType.BUILDING_BLOCK,
    buildingBlockId,
    version,
  });
  const document = (extra: object) => ({ id: 'd1', tenantId: 't1', ...extra }) as never;

  it('names the version of the template', async () => {
    documents.findTemplateVersion.mockResolvedValueOnce({
      template: { number: 'TPL-1', name: 'NDA' },
      version: { version: 3 },
    });

    await expect(service.templateLabel(document({ templateVersionId: 'v3' }))).resolves.toBe('TPL-1 v3 (NDA)');
    await expect(service.templateLabel(document({}))).resolves.toBeNull();
  });

  it('names every building block once, also those that are gone', async () => {
    documents.listBuildingBlocks.mockResolvedValue([{ id: 'b1', number: 'BLK-1' }]);

    await expect(
      service.buildingBlockLabels(
        document({
          frozenDefinition: { blocks: [block('b1', 2), block('b1', 2), block('0123456789'), { type: 'x' }] },
        }),
      ),
    ).resolves.toEqual(['BLK-1 v2', '01234567']);
    expect(documents.listBuildingBlocks).toHaveBeenCalledWith(['b1', '0123456789'], 't1');
    await expect(service.buildingBlockLabels(document({}))).resolves.toEqual([]);
  });

  it('describes signers with their number, role and who uploaded their paper', async () => {
    const parties = [
      { id: 'p1', kind: DocumentPartyKind.CUSTOMER, userId: 'u1', roleKey: 'client' },
      { id: 'p2', kind: DocumentPartyKind.EMPLOYEE, userId: 'u2', roleKey: 'other' },
      { id: 'p3', kind: DocumentPartyKind.EXTERNAL },
    ];
    const evidence = new Map(
      parties.map(({ id }, index) => [
        id,
        { id: `s${index}`, signatureImageStorageKey: 'image', uploadedByUserId: [null, 'staff', 'gone'][index] },
      ]),
    );
    const signatures = await service.listSignatures(
      document({ frozenDefinition: { roles: [{ key: 'client', label: 'Client' }], blocks: [] } }),
      parties as never,
      evidence as never,
      new Map([['image', Buffer.from('PNG')]]),
    );

    expect(
      signatures.map(({ accountNumber, roleLabel, uploadedByName }) => [accountNumber, roleLabel, uploadedByName]),
    ).toEqual([
      ['C-1', 'Client', null],
      ['E-1', 'other', 'staff@example.com'],
      [null, '', 'gone'],
    ]);
    expect(signatures[0].signatureImage).toEqual(Buffer.from('PNG'));
  });

  it('lists what happened with the names of the people', async () => {
    await expect(service.listEvents(document({}), [{ id: 'p1', name: 'Ada' }] as never)).resolves.toEqual([
      { type: DocumentEventType.SIGNED, at, partyName: 'Ada', ipAddress: '203.0.113.7' },
      { type: DocumentEventType.SENT, at, partyName: null, ipAddress: null },
    ]);
  });
});
