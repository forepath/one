import { DocumentsApiService } from './documents-api.service';

describe('DocumentsApiService', () => {
  const document = { id: 'd1', number: 'DOC-1' };
  const documents = {
    findById: jest.fn(async (id: string) => (id === 'd1' ? document : null)),
    hasFinalFile: jest.fn(async () => true),
  };
  const claims = { claim: jest.fn(async () => true), release: jest.fn(async () => false) };
  const history = { append: jest.fn() };
  const notifications = { deliverToCustomer: jest.fn(async () => true) };
  const events = { publishDocument: jest.fn() };
  const service = new DocumentsApiService(
    documents as never,
    claims as never,
    history as never,
    notifications as never,
    events as never,
  );
  const at = new Date();

  beforeEach(() => jest.clearAllMocks());

  it('passes on what the repositories know', async () => {
    await expect(service.findById('d1')).resolves.toBe(document);
    await expect(service.isFinalFile('a.pdf')).resolves.toBe(true);
    await expect(service.claimDelivery('d1', at, 'letter')).resolves.toBe(true);
    await expect(service.releaseDelivery('d1', at)).resolves.toBe(false);
    expect(claims.claim).toHaveBeenCalledWith('d1', at, 'letter');
  });

  it('only sends documents that exist', async () => {
    await expect(service.sendFinalCopy('d1')).resolves.toBe(true);
    await expect(service.sendFinalCopy('d2')).resolves.toBe(false);
    expect(notifications.deliverToCustomer).toHaveBeenCalledTimes(1);

    await service.publishDelivered('d2', 'email');
    expect(events.publishDocument).not.toHaveBeenCalled();
    await service.publishDelivered('d1', 'email');
    expect(events.publishDocument).toHaveBeenCalledWith('document.delivered', document, { channel: 'email' });
  });

  it('writes the delivery into the history', async () => {
    await service.recordDelivery('d1', {
      channel: 'email',
      spoolJobId: 'j1',
      supplementary: false,
      actorUserId: 'a1',
    });

    expect(history.append).toHaveBeenCalledWith({
      documentId: 'd1',
      type: 'delivered',
      actorUserId: 'a1',
      details: { channel: 'email', spoolJobId: 'j1', supplementary: false },
    });
  });
});
