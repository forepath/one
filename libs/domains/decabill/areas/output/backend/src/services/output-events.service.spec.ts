import { OutputEventsService } from './output-events.service';

describe('OutputEventsService', () => {
  const setup = () => {
    const events = { publishInTenant: jest.fn() };

    return { events, service: new OutputEventsService(events as never) };
  };
  const letter = {
    id: 'letter-1',
    tenantId: 'tenant-b',
    userId: 'user-1',
    provider: 'pingen',
    externalId: 'ext-1',
    status: 'undeliverable',
    documentType: 'invoice',
    documentId: 'inv-1',
    documentNumber: 'INV-1',
    supplementary: false,
    pageCount: 2,
    country: 'DE',
    statusReason: 'Moved away',
  };

  it('tells the tenant of a letter about it, without the address or the reason', () => {
    const { service, events } = setup();

    service.publishLetter('letter.undeliverable', letter as never, { previousStatus: 'sent' });

    expect(events.publishInTenant.mock.calls[0]).toEqual([
      'tenant-b',
      'letter.undeliverable',
      {
        letterId: 'letter-1',
        provider: 'pingen',
        externalId: 'ext-1',
        status: 'undeliverable',
        previousStatus: 'sent',
        documentType: 'invoice',
        documentId: 'inv-1',
        documentNumber: 'INV-1',
        supplementary: false,
        pageCount: 2,
        documentEffect: null,
      },
      'user-1',
    ]);
  });

  it('tells about jobs without their title, input or error', () => {
    const { service, events } = setup();
    const job = {
      id: 'job-1',
      tenantId: 'tenant-a',
      kind: 'document.send',
      outputTarget: 'email',
      documentType: 'invoice',
      documentId: 'inv-1',
      attempts: 3,
      createdByUserId: 'admin-1',
      title: 'Send INV-1 to Jane',
      payload: { secret: true },
      error: 'SMTP said no',
    };

    service.publishSpoolJob('spool_job.failed', job as never, {
      status: 'failed',
      finishedAt: new Date('2026-12-01T09:00:00.000Z'),
      errorCode: 'retries_exhausted',
    });
    expect(events.publishInTenant.mock.calls[0][2]).toEqual({
      spoolJobId: 'job-1',
      kind: 'document.send',
      outputTarget: 'email',
      status: 'failed',
      documentType: 'invoice',
      documentId: 'inv-1',
      attempts: 3,
      createdByUserId: 'admin-1',
      finishedAt: '2026-12-01T09:00:00.000Z',
      errorCode: 'retries_exhausted',
    });

    service.publishSpoolJob('spool_job.completed', job as never, { status: 'completed' });
    expect(events.publishInTenant.mock.calls[1][2]).not.toHaveProperty('errorCode');
  });

  it('never stops a letter or a job', () => {
    const { service, events } = setup();

    events.publishInTenant.mockImplementation(() => {
      throw new Error('down');
    });

    expect(() => service.publishLetter('letter.sent', letter as never)).not.toThrow();
  });
});
