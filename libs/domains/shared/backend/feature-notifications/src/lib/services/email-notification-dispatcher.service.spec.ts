import { emailDeliverJob } from '../jobs/email-deliver.job';

import { EmailNotificationDispatcherService } from './email-notification-dispatcher.service';

describe('EmailNotificationDispatcherService', () => {
  const jobs = { enqueue: jest.fn() };
  const emailService = { isEnabled: jest.fn().mockReturnValue(true) };
  const options = {
    applicationId: 'decabill',
    eventCatalog: [],
    scopeMode: 'tenant_id' as const,
    controllerPath: 'admin/webhooks',
    resolveScopeKey: () => 'default',
    assertAdmin: () => undefined,
    email: {
      templateRoots: ['/tmp'],
      emailEventCatalog: ['invoice.issued', 'user.password_reset_requested'],
      subjectRegistry: {
        'invoice-issued': 'Your invoice is ready',
        'password-reset': 'Reset your password',
      },
    },
  };

  beforeEach(() => {
    jobs.enqueue.mockReset().mockResolvedValue(undefined);
    emailService.isEnabled.mockReturnValue(true);
  });

  it('enqueues email-deliver when SMTP is enabled', async () => {
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await service.publish({
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: { invoiceNumber: 'INV-1' },
    });

    expect(jobs.enqueue).toHaveBeenCalledWith(
      emailDeliverJob,
      expect.objectContaining({
        eventType: 'invoice.issued',
        to: 'a@example.com',
        templateKey: 'invoice-issued',
        templateContext: { invoiceNumber: 'INV-1' },
      }),
    );
  });

  it('queues normalized cc recipients (no duplicates, never the primary recipient)', async () => {
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await service.publish({
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      cc: ['A@example.com', 'b@example.com', 'B@example.com', ' '],
      templateKey: 'invoice-issued',
      templateContext: {},
    });

    expect(jobs.enqueue.mock.calls[0][1]).toEqual(
      expect.objectContaining({ to: 'a@example.com', cc: ['b@example.com'] }),
    );
  });

  it('omits cc when none remain after normalization', async () => {
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await service.publish({
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      cc: ['a@example.com'],
      templateKey: 'invoice-issued',
      templateContext: {},
    });

    expect(jobs.enqueue.mock.calls[0][1]).not.toHaveProperty('cc');
  });

  it('maps non-UUID correlation ids to UUID event ids for delivery persistence', async () => {
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await service.publish({
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: {},
      correlationId: 'price-recalc:tenant-a:user-1:2026-07-25',
    });

    const payload = jobs.enqueue.mock.calls[0][1] as { eventId: string };

    expect(payload.eventId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(payload.eventId).not.toBe('price-recalc:tenant-a:user-1:2026-07-25');
  });

  it('encrypts sensitive context fields out of the Redis payload', async () => {
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await service.publish({
      eventType: 'user.password_reset_requested',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'password-reset',
      templateContext: { code: 'OTP-SECRET', expiryText: '1 hour' },
    });

    const payload = jobs.enqueue.mock.calls[0][1] as {
      templateContext: Record<string, unknown>;
      encryptedTemplateSecrets?: string;
    };

    expect(payload.templateContext).toEqual({ expiryText: '1 hour' });
    expect(payload.templateContext.code).toBeUndefined();
    expect(payload.encryptedTemplateSecrets).toEqual(expect.any(String));
    expect(payload.encryptedTemplateSecrets).not.toContain('OTP-SECRET');
  });

  it('rejects event types that are not allowlisted', async () => {
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await expect(
      service.publish({
        eventType: 'invoice.forged',
        scopeKey: 'default',
        to: 'a@example.com',
        templateKey: 'invoice-issued',
        templateContext: {},
      }),
    ).rejects.toThrow('Email event type is not allowlisted');

    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('skips enqueue when SMTP is disabled', async () => {
    emailService.isEnabled.mockReturnValue(false);
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    await service.publish({
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: {},
    });

    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('publishFireAndForget swallows enqueue errors', async () => {
    const { Logger } = await import('@nestjs/common');
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    jobs.enqueue.mockRejectedValueOnce(new Error('redis down'));
    const service = new EmailNotificationDispatcherService(options, jobs as never, emailService as never);

    service.publishFireAndForget({
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: {},
    });

    await new Promise((resolve) => setImmediate(resolve));

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to enqueue email'));
    warnSpy.mockRestore();
  });
});
