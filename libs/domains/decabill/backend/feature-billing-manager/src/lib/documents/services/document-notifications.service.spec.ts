import { runWithTenantId } from '@forepath/shared/backend';

import { DocumentPartyAction, DocumentPartyKind, DocumentPartyStatus } from '../constants/document.constants';

import {
  DocumentNotificationsService,
  documentPartyCounts,
  documentSigningUrl,
} from './document-notifications.service';

const document = {
  id: 'doc-1',
  tenantId: 't1',
  number: 'DOC-2026-00001',
  title: 'NDA',
  language: 'en',
  status: 'in_progress',
  customerUserId: 'cust-1',
  finalStorageKey: null as string | null,
  voidReason: null as string | null,
} as never as Parameters<DocumentNotificationsService['sent']>[0];
const party = (id: string, kind: DocumentPartyKind, extra: Record<string, unknown> = {}) => ({
  id,
  tenantId: 't1',
  documentId: 'doc-1',
  kind,
  action: DocumentPartyAction.SIGN,
  status: DocumentPartyStatus.INVITED,
  signingOrder: 1,
  roleKey: 'r',
  userId: null,
  name: `${id} name`,
  email: `${id}@example.com`,
  invitedAt: new Date(),
  ...extra,
});

function setup(parties: ReturnType<typeof party>[]) {
  const emails = {
    publishDocumentSignatureRequest: jest.fn().mockResolvedValue(true),
    publishDocumentSigningCode: jest.fn().mockResolvedValue(true),
    publishDocumentCompleted: jest.fn().mockResolvedValue(true),
    publishDocumentClosed: jest.fn().mockResolvedValue(true),
  };
  const webhooks = { publishDocument: jest.fn(), publishDocumentParty: jest.fn() };
  const storedFiles = {
    findByScopeKey: jest.fn().mockResolvedValue({ id: 'sf', shas: { short: 'abc1234', long: 'x' } }),
  };
  const service = new DocumentNotificationsService(
    { find: jest.fn().mockResolvedValue(parties) } as never,
    emails as never,
    webhooks as never,
    { getConfig: () => ({ name: 'Acme GmbH' }) } as never,
    { getFrontendUrlForTenant: () => 'http://localhost:4202' } as never,
    storedFiles as never,
  );

  return { service, emails, webhooks };
}

describe('DocumentNotificationsService', () => {
  it('invites external signers with their personal link and accounts with the console page', async () => {
    const external = party('p-ext', DocumentPartyKind.EXTERNAL);
    const employee = party('p-emp', DocumentPartyKind.EMPLOYEE, { userId: 'emp-1' });
    const { service, emails, webhooks } = setup([external, employee]);

    await runWithTenantId('t1', async () => {
      await service.partyInvited(document, external as never, 'TOKEN123');
      await service.partyInvited(document, employee as never);
    });

    expect(webhooks.publishDocumentParty).toHaveBeenCalledWith('document.party.invited', document, external, {
      signers: 2,
      signed: 0,
      copyRecipients: 0,
    });
    expect(emails.publishDocumentSignatureRequest).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        signingUrl: 'http://localhost:4202/sign/TOKEN123',
        personalLink: true,
        senderName: 'Acme GmbH',
        reminder: false,
      }),
    );
    expect(emails.publishDocumentSignatureRequest).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        signingUrl: 'http://localhost:4202/administration/documents/doc-1/sign',
        personalLink: false,
      }),
    );
  });

  it('builds signing urls from full links, bare tokens and party kinds', () => {
    expect(
      documentSigningUrl({ id: 'd' }, { kind: 'external' }, 'https://console.example', 'https://x.test/sign/a'),
    ).toBe('https://x.test/sign/a');
    expect(documentSigningUrl({ id: 'd' }, { kind: 'customer' }, 'http://localhost:4202')).toBe(
      'http://localhost:4202/documents/d/sign',
    );
  });

  it('counts signers without replaced parties and copy recipients separately', () => {
    expect(
      documentPartyCounts([
        party('a', DocumentPartyKind.CUSTOMER, { status: DocumentPartyStatus.SIGNED }),
        party('b', DocumentPartyKind.EXTERNAL, { status: DocumentPartyStatus.REPLACED }),
        party('c', DocumentPartyKind.EXTERNAL, { action: DocumentPartyAction.CC, status: DocumentPartyStatus.PENDING }),
      ] as never),
    ).toEqual({ signers: 1, signed: 1, copyRecipients: 1 });
  });

  it('notifies the other informed signers when one declines (copy recipients only get final copies)', async () => {
    const decliner = party('p-1', DocumentPartyKind.CUSTOMER, { userId: 'cust-1' });
    const other = party('p-2', DocumentPartyKind.EXTERNAL);
    const pending = party('p-3', DocumentPartyKind.EXTERNAL, { invitedAt: null, status: DocumentPartyStatus.PENDING });
    const copy = party('p-4', DocumentPartyKind.EXTERNAL, { action: DocumentPartyAction.CC });
    const { service, emails, webhooks } = setup([decliner, other, pending, copy]);

    await runWithTenantId('t1', () => service.partyDeclined(document, decliner as never));

    expect(webhooks.publishDocumentParty).toHaveBeenCalledWith(
      'document.party.declined',
      document,
      decliner,
      expect.any(Object),
    );
    expect(webhooks.publishDocument).toHaveBeenCalledWith('document.declined', document, expect.any(Object));
    expect(emails.publishDocumentClosed).toHaveBeenCalledTimes(1);
    expect(emails.publishDocumentClosed).toHaveBeenCalledWith(
      'declined',
      expect.objectContaining({ party: expect.objectContaining({ id: 'p-2' }) }),
    );
  });

  it('sends the final copy to every active party with the Document ID and verify link', async () => {
    const parties = [
      party('p-1', DocumentPartyKind.CUSTOMER, { userId: 'cust-1', status: DocumentPartyStatus.SIGNED }),
      party('p-2', DocumentPartyKind.EXTERNAL, { status: DocumentPartyStatus.REPLACED }),
      party('p-3', DocumentPartyKind.EXTERNAL, { action: DocumentPartyAction.CC }),
    ];
    const { service, emails, webhooks } = setup(parties);
    const completed = { ...(document as object), status: 'completed', finalStorageKey: 'final.pdf' } as never;

    await runWithTenantId('t1', () => service.completed(completed));

    expect(webhooks.publishDocument).toHaveBeenCalledWith('document.completed', completed, {
      counts: { signers: 1, signed: 1, copyRecipients: 1 },
      documentIdShort: 'abc1234',
    });
    expect(emails.publishDocumentCompleted.mock.calls.map(([input]) => input.party.id)).toEqual(['p-1', 'p-3']);
    expect(emails.publishDocumentCompleted).toHaveBeenCalledWith(
      expect.objectContaining({
        pdfStorageKey: 'final.pdf',
        documentIdShort: 'abc1234',
        verifyUrl: 'http://localhost:4202/verify?documentId=abc1234',
      }),
    );
  });

  it('delivers the final copy to the customer (Send action) and never throws from lifecycle notices', async () => {
    const { service, emails, webhooks } = setup([]);
    const completed = { ...(document as object), finalStorageKey: 'final.pdf' } as never;

    await expect(runWithTenantId('t1', () => service.deliverToCustomer(completed))).resolves.toBe(true);
    expect(emails.publishDocumentCompleted).toHaveBeenCalledWith(
      expect.objectContaining({ party: expect.objectContaining({ kind: 'customer', userId: 'cust-1' }) }),
    );

    webhooks.publishDocument.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(runWithTenantId('t1', () => service.voided(document))).resolves.toBeUndefined();
  });
});
