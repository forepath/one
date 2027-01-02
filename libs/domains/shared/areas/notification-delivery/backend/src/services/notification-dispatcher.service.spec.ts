import { recordSharedCounter } from '@forepath/shared/backend/util-otel';

import { webhookDeliverJob } from '../jobs/webhook-deliver.job';
import { deliverySettings } from '../testing/notification-delivery.testing';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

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
  } as unknown as ResolvedDeliveryOptions;
  const endpointsRepository = {
    listForDispatch: jest.fn(),
  };
  const enqueue = jest.fn().mockResolvedValue(undefined);
  const jobs = { enqueue };
  let service: NotificationDispatcherService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationDispatcherService(
      endpointsRepository as never,
      options,
      jobs as never,
      deliverySettings(),
    );
  });

  it('enqueues delivery jobs only for matching enabled endpoints in scope', async () => {
    endpointsRepository.listForDispatch.mockResolvedValue([
      { id: 'endpoint-1', clientId: null, enabled: true },
      { id: 'endpoint-2', clientId: 'client-b', enabled: true },
    ]);

    await service.dispatch({
      type: 'invoice.issued',
      scopeKey: 'tenant-a',
      clientId: 'client-a',
      data: { invoiceId: 'inv-1' },
    });

    expect(endpointsRepository.listForDispatch).toHaveBeenCalledWith('tenant-a', 'invoice.issued');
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

  it('never fails for who publishes, and goes on when a listener fails', async () => {
    const event = { type: 'invoice.issued', scopeKey: 'tenant-a', data: {} };
    const heard = jest.fn();
    const stop = service.addListener(heard);

    endpointsRepository.listForDispatch.mockRejectedValue(new Error('no database'));
    service.addListener(() => {
      throw new Error('broken');
    });
    service.addListener(heard);
    expect(() => service.publish(event)).not.toThrow();
    stop();
    service.publish(event);
    await new Promise((resolve) => setImmediate(resolve));
    expect(heard.mock.calls).toEqual([[event]]);
  });

  it('tells contributors about every event, also without a webhook', async () => {
    const listeners = { deliver: jest.fn().mockResolvedValue(undefined) };
    const event = { type: 'invoice.issued', scopeKey: 'tenant-a', data: { invoiceId: 'inv-1' } };

    endpointsRepository.listForDispatch.mockResolvedValue([]);
    await new NotificationDispatcherService(
      endpointsRepository as never,
      options,
      jobs as never,
      deliverySettings(),
      listeners as never,
    ).dispatch(event);

    expect(listeners.deliver).toHaveBeenCalledWith(event);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('never enqueues sensitive events for GET endpoints, even with a stored subscription', async () => {
    endpointsRepository.listForDispatch.mockResolvedValue([
      { id: 'endpoint-get', clientId: null, enabled: true, httpMethod: 'GET' },
      { id: 'endpoint-post', clientId: null, enabled: true, httpMethod: 'POST' },
    ]);

    await service.dispatch({ type: 'invoice.issued', scopeKey: 'tenant-a', data: { invoiceId: 'inv-1' } });

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      webhookDeliverJob,
      expect.objectContaining({ endpointId: 'endpoint-post' }),
      expect.anything(),
    );
  });

  it('still delivers non-sensitive events to GET endpoints', async () => {
    endpointsRepository.listForDispatch.mockResolvedValue([
      { id: 'endpoint-get', clientId: null, enabled: true, httpMethod: 'GET' },
    ]);

    await service.dispatch({ type: 'meter.created', scopeKey: 'tenant-a', data: { meterId: 'm-1' } });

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
      deliverySettings(),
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
    endpointsRepository.listForDispatch.mockResolvedValue([{ id: 'endpoint-2', clientId: 'client-b', enabled: true }]);

    await service.dispatch({
      type: 'ticket.updated',
      scopeKey: 'instance',
      clientId: 'client-a',
      data: { ticketId: 't-1' },
    });

    expect(enqueue).not.toHaveBeenCalled();
  });

  it('throttles high-volume chat events using time buckets', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(120_000);
    endpointsRepository.listForDispatch.mockResolvedValue([{ id: 'endpoint-1', clientId: 'client-a' }]);

    await service.dispatch({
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
      endpointsRepository.listForDispatch.mockResolvedValue([]);

      await service.dispatch({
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
        deliverySettings(),
      );

      endpointsRepository.listForDispatch.mockResolvedValue([{ id: 'endpoint-1', clientId: null }]);

      await instanceService.dispatch({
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
      endpointsRepository.listForDispatch.mockRejectedValue(new Error('db down'));

      await expect(
        service.dispatch({ type: 'invoice.issued', scopeKey: 'tenant-a', data: { invoiceId: 'inv-1' } }),
      ).rejects.toThrow('db down');
      expect(recordSharedCounterMock).toHaveBeenCalledWith(
        'notifications.events.emitted_total',
        expect.objectContaining({ event_type: 'invoice.issued' }),
      );
    });
  });
});
