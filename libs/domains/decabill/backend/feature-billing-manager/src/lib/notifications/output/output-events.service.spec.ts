import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { letterEventTypeForStatus } from './output-event-payloads';
import { OutputEventsService } from './output-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('OutputEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  describe('documents, letters, spool jobs and accounting', () => {
    const setup = () => {
      const dispatcher = { publish: jest.fn() };
      const publisher = new OutputEventsService(createEvents(dispatcher));
      const calls = () => (dispatcher.publish as jest.Mock).mock.calls;
      const last = () =>
        calls()[calls().length - 1]?.[0] as {
          type: string;
          scopeKey: string;
          clientId?: string;
          data: Record<string, unknown>;
        };

      return { publisher, last };
    };

    it('publishes letter events in the letter tenant without address or reason', () => {
      const actual = jest.requireActual('@forepath/shared/backend/util-http-context');
      const { publisher, last } = setup();

      getTenantIdOrDefaultMock.mockImplementation(actual.getTenantIdOrDefault);

      publisher.publishLetter(
        'letter.undeliverable',
        {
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
        } as never,
        { previousStatus: 'sent' },
      );

      expect(last().scopeKey).toBe('tenant-b');
      expect(Object.keys(last().data).sort()).toEqual(
        [
          'tenantId',
          'letterId',
          'provider',
          'externalId',
          'status',
          'previousStatus',
          'documentType',
          'documentId',
          'documentNumber',
          'supplementary',
          'pageCount',
          'documentEffect',
        ].sort(),
      );
      expect(letterEventTypeForStatus('cancelled')).toBe('letter.canceled');
      expect(letterEventTypeForStatus('unknown')).toBeNull();
    });

    it('publishes spool job events without title, payload or error text', () => {
      const { publisher, last } = setup();

      publisher.publishSpoolJob(
        'spool_job.failed',
        {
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
        } as never,
        { status: 'failed', finishedAt: new Date('2026-12-01T09:00:00.000Z'), errorCode: 'retries_exhausted' },
      );

      expect(last().data).toEqual({
        tenantId: 'tenant-a',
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

      publisher.publishSpoolJob('spool_job.completed', { id: 'job-2', tenantId: 'tenant-a', attempts: 1 } as never, {
        status: 'completed',
      });
      expect(last().data).not.toHaveProperty('errorCode');
    });
  });
});
