import { DocumentsEventsService } from './documents-events.service';

describe('DocumentsEventsService', () => {
  const events = { publish: jest.fn() };
  const live = { changed: jest.fn() };
  const service = new DocumentsEventsService(events as never, live as never);

  beforeEach(() => jest.clearAllMocks());

  const document = { id: 'doc-1', number: 'DOC-1', status: 'sent', customerUserId: 'user-1', title: 'NDA' };

  it('never names the title of a document', () => {
    service.publishDocument('document.sent', document as never, { channel: 'email' });

    const [type, data, userId] = events.publish.mock.calls[0];

    expect([type, userId]).toEqual(['document.sent', 'user-1']);
    expect(data).toEqual(expect.objectContaining({ number: 'DOC-1', status: 'sent' }));
    expect(JSON.stringify(data)).not.toContain('NDA');
  });

  it('never names a person who signs', () => {
    service.publishDocumentParty(
      'document.party.signed',
      document as never,
      {
        id: 'party-1',
        kind: 'external',
        action: 'sign',
        status: 'signed',
        signingOrder: 1,
        name: 'Ada',
      } as never,
    );

    expect(JSON.stringify(events.publish.mock.calls[0])).not.toContain('Ada');
  });

  it('tells open pages about changes of a document and of its parties', () => {
    const notice = [expect.objectContaining({ area: 'documents' }), { id: 'doc-1', action: 'updated' }];

    service.publishDocument('document.completed', document as never);
    service.publishDocumentParty('document.party.signed', document as never, { id: 'p1' } as never);

    expect(live.changed.mock.calls).toEqual([notice, notice]);
  });
});
