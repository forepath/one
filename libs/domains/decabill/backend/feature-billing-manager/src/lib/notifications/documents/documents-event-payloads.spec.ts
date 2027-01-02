import { toDocumentPartyWebhookPayload } from './documents-event-payloads';
import { toDocumentWebhookPayload } from './documents-event-payloads';

describe('payloads of documents', () => {
  it('maps documents and parties to ids, numbers, states and counts only', () => {
    const document = {
      id: 'doc-1',
      number: 'DOC-2026-00001',
      status: 'completed',
      language: 'de',
      source: 'editor',
      templateId: 'tpl-1',
      templateVersionId: 'tv-1',
      customerUserId: 'cust-1',
      sentAt: new Date('2026-12-01T00:00:00Z'),
      expiresAt: null,
      completedAt: new Date('2026-12-02T00:00:00Z'),
      title: 'NDA with Jane',
      message: 'secret',
      voidReason: 'reason',
    };
    const payload = toDocumentWebhookPayload(document, {
      counts: { signers: 2, signed: 2, copyRecipients: 1 },
      documentIdShort: 'abc1234',
    });

    expect(payload).toEqual({
      documentId: 'doc-1',
      number: 'DOC-2026-00001',
      status: 'completed',
      language: 'de',
      source: 'editor',
      templateId: 'tpl-1',
      templateVersionId: 'tv-1',
      customerUserId: 'cust-1',
      sentAt: '2026-12-01T00:00:00.000Z',
      expiresAt: null,
      completedAt: '2026-12-02T00:00:00.000Z',
      counts: { signers: 2, signed: 2, copyRecipients: 1 },
      documentIdShort: 'abc1234',
    });

    const party = toDocumentPartyWebhookPayload(document, {
      id: 'p-1',
      roleKey: 'client',
      kind: 'external',
      action: 'sign',
      status: 'signed',
      signingOrder: 1,
      method: 'paper',
      name: 'Jane Doe',
      email: 'jane@example.com',
      declineReason: 'no',
    } as never);

    expect(party).toEqual(
      expect.objectContaining({
        partyId: 'p-1',
        roleKey: 'client',
        kind: 'external',
        partyStatus: 'signed',
        userId: null,
      }),
    );
    expect(JSON.stringify(party)).not.toMatch(/Jane|example\.com|NDA|secret|reason|"no"/);
  });
});
