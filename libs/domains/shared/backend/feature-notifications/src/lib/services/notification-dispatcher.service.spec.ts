import { recordSharedCounter } from '@forepath/shared/backend/util-otel';

import { webhookDeliverJob } from '../jobs/webhook-deliver.job';

import { NotificationDispatcherService } from './notification-dispatcher.service';

jest.mock('@forepath/shared/backend/util-otel', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-otel'),
  recordSharedCounter: jest.fn(),
}));

describe('NotificationDispatcherService', () => {
  const options = {
    applicationId: 'decabill',
    eventCatalog: ['invoice.issued'],
    scopeMode: 'tenant_id' as const,
    controllerPath: 'admin/billing/webhooks',
    resolveScopeKey: () => 'tenant-a',
    assertAdmin: () => undefined,
  };
  const endpointsRepository = {
    findMatchingForDispatch: jest.fn(),
  };
  const enqueue = jest.fn().mockResolvedValue(undefined);
  const jobs = { enqueue };
  let service: NotificationDispatcherService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationDispatcherService(endpointsRepository as never, options, jobs as never);
  });

  it('enqueues delivery jobs only for matching enabled endpoints in scope', async () => {
    endpointsRepository.findMatchingForDispatch.mockResolvedValue([
      { id: 'endpoint-1', clientId: null, enabled: true },
      { id: 'endpoint-2', clientId: 'client-b', enabled: true },
    ]);

    await service.publish({
      type: 'invoice.issued',
      scopeKey: 'tenant-a',
      clientId: 'client-a',
      data: { invoiceId: 'inv-1' },
    });

    expect(endpointsRepository.findMatchingForDispatch).toHaveBeenCalledWith('tenant-a', 'invoice.issued');
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      webhookDeliverJob,
      expect.objectContaining({
        endpointId: 'endpoint-1',
        scopeKey: 'tenant-a',
        clientId: 'client-a',
        attempt: 1,
      }),
      { id: ['webhook', expect.any(String), 'endpoint-1'] },
    );
  });

  it('tells contributors about every event, also without a webhook', async () => {
    const listeners = { deliver: jest.fn().mockResolvedValue(undefined) };
    const event = { type: 'invoice.issued', scopeKey: 'tenant-a', data: { invoiceId: 'inv-1' } };

    endpointsRepository.findMatchingForDispatch.mockResolvedValue([]);
    await new NotificationDispatcherService(
      endpointsRepository as never,
      options,
      jobs as never,
      listeners as never,
    ).publish(event);

    expect(listeners.deliver).toHaveBeenCalledWith(event);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('never enqueues sensitive events for GET endpoints, even with a stored subscription', async () => {
    endpointsRepository.findMatchingForDispatch.mockResolvedValue([
      { id: 'endpoint-get', clientId: null, enabled: true, httpMethod: 'GET' },
      { id: 'endpoint-post', clientId: null, enabled: true, httpMethod: 'POST' },
    ]);

    await service.publish({ type: 'invoice.issued', scopeKey: 'tenant-a', data: { invoiceId: 'inv-1' } });

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      webhookDeliverJob,
      expect.objectContaining({ endpointId: 'endpoint-post' }),
      expect.anything(),
    );
  });

  it('still delivers non-sensitive events to GET endpoints', async () => {
    endpointsRepository.findMatchingForDispatch.mockResolvedValue([
      { id: 'endpoint-get', clientId: null, enabled: true, httpMethod: 'GET' },
    ]);

    await service.publish({ type: 'meter.created', scopeKey: 'tenant-a', data: { meterId: 'm-1' } });

    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('includes tenant_id in envelope for tenant-scoped applications', () => {
    const envelope = service.buildEnvelope({
      type: 'invoice.issued',
      scopeKey: 'tenant-a',
      data: { invoiceId: 'inv-1' },
    });

    expect(envelope.tenant_id).toBe('tenant-a');
    expect(envelope.application).toBe('decabill');
    expect(envelope.data.object).toEqual({ invoiceId: 'inv-1' });
  });

  it('omits tenant_id for instance-scoped applications', () => {
    const instanceService = new NotificationDispatcherService(
      endpointsRepository as never,
      { ...options, scopeMode: 'instance', applicationId: 'agenstra' },
      jobs as never,
    );
    const envelope = instanceService.buildEnvelope({
      type: 'ticket.created',
      scopeKey: 'instance',
      clientId: 'client-a',
      data: { ticketId: 't-1' },
    });

    expect(envelope.tenant_id).toBeNull();
    expect(envelope.client_id).toBe('client-a');
  });

  it('does not enqueue when no endpoints match client filter', async () => {
    endpointsRepository.findMatchingForDispatch.mockResolvedValue([
      { id: 'endpoint-2', clientId: 'client-b', enabled: true },
    ]);

    await service.publish({
      type: 'ticket.updated',
      scopeKey: 'instance',
      clientId: 'client-a',
      data: { ticketId: 't-1' },
    });

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('throttles high-volume chat events using time buckets', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(120_000);
    endpointsRepository.findMatchingForDispatch.mockResolvedValue([{ id: 'endpoint-1', clientId: 'client-a' }]);

    await service.publish({
      type: 'chat_message.created',
      scopeKey: 'instance',
      clientId: 'client-a',
      data: { message: 'hello' },
    });

    expect(enqueue).toHaveBeenCalledWith(webhookDeliverJob, expect.anything(), {
      id: ['webhook', 'chat_message.created', 'endpoint-1', 'client-a', 2],
    });
  });

  describe('notifications.events.emitted_total', () => {
    const recordSharedCounterMock = recordSharedCounter as jest.MockedFunction<typeof recordSharedCounter>;

    it('counts every published event with tenant_id before endpoint matching (tenant scope)', async () => {
      endpointsRepository.findMatchingForDispatch.mockResolvedValue([]);

      await service.publish({
        type: 'invoice.issued',
        scopeKey: 'tenant-a',
        data: { invoiceId: 'inv-1' },
      });

      expect(recordSharedCounterMock).toHaveBeenCalledWith('notifications.events.emitted_total', {
        app: 'decabill',
        event_type: 'invoice.issued',
        tenant_id: 'tenant-a',
      });
      expect(recordSharedCounterMock).not.toHaveBeenCalledWith(
        'notifications.events.published_total',
        expect.anything(),
      );
      expect(enqueue).not.toHaveBeenCalled();
    });

    it('omits tenant_id in instance scope and keeps the per-endpoint published counter', async () => {
      const instanceService = new NotificationDispatcherService(
        endpointsRepository as never,
        { ...options, scopeMode: 'instance', applicationId: 'agenstra' },
        jobs as never,
      );

      endpointsRepository.findMatchingForDispatch.mockResolvedValue([{ id: 'endpoint-1', clientId: null }]);

      await instanceService.publish({
        type: 'ticket.updated',
        scopeKey: 'instance',
        clientId: 'client-a',
        data: { ticketId: 't-1' },
      });

      expect(recordSharedCounterMock).toHaveBeenCalledWith('notifications.events.emitted_total', {
        app: 'agenstra',
        event_type: 'ticket.updated',
      });
      expect(recordSharedCounterMock).toHaveBeenCalledWith('notifications.events.published_total', {
        channel: 'webhook',
        event_type: 'ticket.updated',
        app: 'agenstra',
      });
    });

    it('counts the event even when the endpoint lookup fails', async () => {
      endpointsRepository.findMatchingForDispatch.mockRejectedValue(new Error('db down'));

      await expect(
        service.publish({ type: 'invoice.issued', scopeKey: 'tenant-a', data: { invoiceId: 'inv-1' } }),
      ).rejects.toThrow('db down');
      expect(recordSharedCounterMock).toHaveBeenCalledWith(
        'notifications.events.emitted_total',
        expect.objectContaining({ event_type: 'invoice.issued' }),
      );
    });
  });
});
