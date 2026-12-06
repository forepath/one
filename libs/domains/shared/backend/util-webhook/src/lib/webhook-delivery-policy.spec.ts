import { BadRequestException } from '@nestjs/common';

import { assertWebhookEndpointDeliveryPolicy, isWebhookSensitiveEventType } from './webhook-delivery-policy';

describe('assertWebhookEndpointDeliveryPolicy', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('rejects query_param auth in production', () => {
    process.env.NODE_ENV = 'production';

    expect(() =>
      assertWebhookEndpointDeliveryPolicy({
        httpMethod: 'GET',
        auth: { authType: 'query_param', authValue: 'secret' },
        subscribedEvents: ['ping.event'],
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects query_param auth when NODE_ENV is unset (treated as production)', () => {
    const originalJestWorker = process.env.JEST_WORKER_ID;

    delete process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;

    try {
      expect(() =>
        assertWebhookEndpointDeliveryPolicy({
          httpMethod: 'GET',
          auth: { authType: 'query_param', authValue: 'secret' },
          subscribedEvents: ['ping.event'],
        }),
      ).toThrow(BadRequestException);
    } finally {
      process.env.JEST_WORKER_ID = originalJestWorker;
    }
  });

  it('rejects GET webhooks for sensitive events', () => {
    process.env.NODE_ENV = 'development';

    expect(() =>
      assertWebhookEndpointDeliveryPolicy({
        httpMethod: 'GET',
        auth: { authType: 'none' },
        subscribedEvents: ['chat_message.created'],
      }),
    ).toThrow('GET webhooks cannot subscribe to sensitive event types');
  });

  it.each([
    'agent.created',
    'agent.updated',
    'agent.deleted',
    'knowledge_node.created',
    'knowledge_node.updated',
    'knowledge_node.deleted',
    'invoice.paid',
    'agent_task.created',
    'agent_task.updated',
    'agent_task.deleted',
    'ticket_automation_run.created',
    'ticket_automation_run.completed',
    'agent.started',
    'agent.session_failed',
    'agent.chat_failed',
    'agent.permission_denied',
    'agent.sandbox_creation_failed',
    'egress.guard_failed',
    'chat_session.created',
    'attachment.created',
    'environment_variable.updated',
    'chat_plan.created',
    'chat_plan.canceled',
    'setting.updated',
    'customer_profile.updated',
    'supplier_invoice.created',
    'invoice.overdue',
    'offer.accepted',
    'dunning_case.closed',
    'time_entry.created',
    'vehicle.trip.created',
    'vehicle.licence_check.overdue',
    'vehicle.accident.updated',
    'inventory_lending.created',
    'withdrawal_request.created',
  ])('treats content-bearing event %s as sensitive (no GET delivery)', (eventType) => {
    expect(isWebhookSensitiveEventType(eventType)).toBe(true);
  });
});
