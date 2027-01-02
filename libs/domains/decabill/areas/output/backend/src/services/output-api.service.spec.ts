import { OutputApiService } from './output-api.service';

describe('OutputApiService', () => {
  const entity = { id: 'j', kind: 'document.send', status: 'queued', payload: {}, createdAt: new Date(0) };
  const job = expect.objectContaining({ id: 'j', canCancel: true, createdAt: '1970-01-01T00:00:00.000Z' });
  const spooler = { create: jest.fn(async () => entity), countByStatus: jest.fn(async () => ({ failed: 1 })) };
  const delivery = { send: jest.fn(async () => entity) };
  const preferred = { sendIfPreferred: jest.fn(async () => 'j') };
  const providers = { getAvailability: jest.fn(() => ({ available: false, provider: null, providerName: null })) };
  const archive = { archive: jest.fn(async () => ({ storedFileId: 's', storageKey: 'k' })) };
  const letters = { countByStatus: jest.fn(async () => ({ sent: 2 })) };
  const api = new OutputApiService(
    spooler as never,
    delivery as never,
    preferred as never,
    providers as never,
    archive as never,
    letters as never,
  );

  it('answers with jobs as people see them', async () => {
    const request = { documentType: 'offer', documentId: 'o', channel: 'email' } as const;

    await expect(api.createJob({ kind: 'print.offer_document' } as never)).resolves.toEqual(job);
    await expect(api.sendDocument(request)).resolves.toEqual(job);
    expect(delivery.send).toHaveBeenCalledWith(request);
  });

  it('posts letters for customers who prefer them', async () => {
    await expect(api.sendPreferredLetter({ documentId: 'o' } as never)).resolves.toBe('j');
    expect(api.getPostalAvailability().available).toBe(false);
  });

  it('archives exports and counts', async () => {
    const output = { content: Buffer.from('a'), fileName: 'a.csv', contentType: 'text/csv' };

    await expect(api.archiveExport('accountingExports', 'hq', output)).resolves.toEqual({
      storedFileId: 's',
      storageKey: 'k',
    });
    expect(archive.archive).toHaveBeenCalledWith('accountingExports', 'hq', output);
    await expect(api.countJobs()).resolves.toEqual({ failed: 1 });
    await expect(api.countLetters()).resolves.toEqual({ sent: 2 });
  });
});
