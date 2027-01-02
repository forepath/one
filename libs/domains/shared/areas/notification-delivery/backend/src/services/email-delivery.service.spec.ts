import { MessageCatalog } from '@forepath/shared/backend/util-i18n';
import { createJsonAes256GcmTransformer } from '@shared/backend/util-crypto';

import { deliverySettings } from '../testing/notification-delivery.testing';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';

import { EmailDeliveryService } from './email-delivery.service';

describe('EmailDeliveryService', () => {
  const emailService = {
    sendOrThrow: jest.fn().mockResolvedValue(undefined),
  };
  const templateRenderer = {
    render: jest.fn().mockReturnValue({ html: '<p>Hi</p>', text: 'Hi' }),
  };
  const deliveriesRepository = {
    create: jest.fn().mockResolvedValue({ id: 'd1' }),
  };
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
  } as unknown as ResolvedDeliveryOptions;
  const settings = deliverySettings({
    companyName: 'Acme GmbH',
    companyAddressLine1: 'Main St 1',
    companyEmail: 'billing@acme.example',
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders, sends, and logs success with lazy company branding', async () => {
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await service.deliver({
      eventId: 'e1',
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: { invoiceNumber: 'INV-1', code: 'SECRET' },
      attempt: 1,
      maxAttempts: 3,
    });

    expect(templateRenderer.render).toHaveBeenCalledWith(
      ['/tmp'],
      'invoice-issued',
      expect.objectContaining({
        invoiceNumber: 'INV-1',
        code: 'SECRET',
        companyName: 'Acme GmbH',
        companyFrom: {
          name: 'Acme GmbH',
          lines: ['Main St 1'],
          email: 'billing@acme.example',
        },
      }),
      { messages: undefined, language: 'en' },
    );
    expect(emailService.sendOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'a@example.com',
        subject: 'Your invoice is ready',
        html: '<p>Hi</p>',
        text: 'Hi',
      }),
    );
    expect(deliveriesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        templateContext: { invoiceNumber: 'INV-1' },
      }),
    );
  });

  it('sends to cc recipients and logs them', async () => {
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await service.deliver({
      eventId: 'e1',
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      cc: ['b@example.com', 'c@example.com'],
      templateKey: 'invoice-issued',
      templateContext: { invoiceNumber: 'INV-1' },
      attempt: 1,
    });

    expect(emailService.sendOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'a@example.com', cc: ['b@example.com', 'c@example.com'] }),
    );
    expect(deliveriesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: 'a@example.com', ccRecipients: 'b@example.com, c@example.com' }),
    );
  });

  it('sends without cc and logs no cc recipients by default', async () => {
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await service.deliver({
      eventId: 'e1',
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: {},
      attempt: 1,
    });

    expect(emailService.sendOrThrow.mock.calls[0][0]).not.toHaveProperty('cc');
    expect(deliveriesRepository.create).toHaveBeenCalledWith(expect.objectContaining({ ccRecipients: null }));
  });

  it('unseals encrypted secrets before render and strips them from delivery logs', async () => {
    const encryptedTemplateSecrets = createJsonAes256GcmTransformer().to({ code: 'OTP-SECRET' }) as string;
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await service.deliver({
      eventId: 'e1',
      eventType: 'user.password_reset_requested',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'password-reset',
      templateContext: { expiryText: '1 hour' },
      encryptedTemplateSecrets,
      attempt: 1,
      maxAttempts: 3,
    });

    expect(templateRenderer.render).toHaveBeenCalledWith(
      ['/tmp'],
      'password-reset',
      expect.objectContaining({
        expiryText: '1 hour',
        code: 'OTP-SECRET',
      }),
      { messages: undefined, language: 'en' },
    );
    expect(deliveriesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        templateContext: { expiryText: '1 hour' },
      }),
    );
  });

  it('resolves and attaches documents via injected the application', async () => {
    const pdf = Buffer.from('pdf');
    const attachmentResolver = {
      resolve: jest.fn().mockResolvedValue([{ filename: 'INV-1.pdf', content: pdf }]),
    };
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
      attachmentResolver as never,
    );

    await service.deliver({
      eventId: 'e1',
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: { invoiceNumber: 'INV-1' },
      attachments: [{ storageKey: 'sub/inv.pdf', filename: 'INV-1.pdf' }],
      attempt: 1,
      maxAttempts: 3,
    });

    expect(attachmentResolver.resolve).toHaveBeenCalledWith([{ storageKey: 'sub/inv.pdf', filename: 'INV-1.pdf' }]);
    expect(emailService.sendOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [{ filename: 'INV-1.pdf', content: pdf }],
      }),
    );
  });

  it('fails when attachments are present but resolver is missing', async () => {
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await expect(
      service.deliver({
        eventId: 'e1',
        eventType: 'invoice.issued',
        scopeKey: 'default',
        to: 'a@example.com',
        templateKey: 'invoice-issued',
        templateContext: {},
        attachments: [{ storageKey: 'sub/inv.pdf', filename: 'INV-1.pdf' }],
        attempt: 1,
        maxAttempts: 3,
      }),
    ).rejects.toThrow('the application offers none');
  });

  it('rejects delivery for non-allowlisted template keys', async () => {
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await expect(
      service.deliver({
        eventId: 'e1',
        eventType: 'invoice.issued',
        scopeKey: 'default',
        to: 'a@example.com',
        templateKey: '../etc/passwd',
        templateContext: {},
        attempt: 1,
        maxAttempts: 3,
      }),
    ).rejects.toThrow('Invalid email template key');
  });

  it('logs failure and rethrows for BullMQ retry', async () => {
    emailService.sendOrThrow.mockRejectedValueOnce(new Error('SMTP down'));
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      options,
      settings,
    );

    await expect(
      service.deliver({
        eventId: 'e1',
        eventType: 'invoice.issued',
        scopeKey: 'default',
        to: 'a@example.com',
        templateKey: 'invoice-issued',
        templateContext: {},
        attempt: 1,
        maxAttempts: 3,
      }),
    ).rejects.toThrow('SMTP down');

    expect(deliveriesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, errorMessage: 'SMTP down' }),
    );
  });

  it('renders in the payload language, else the module default, with catalog subjects', async () => {
    const messages = new MessageCatalog({ en: { 's.k': 'Hello' }, de: { 's.k': 'Hallo' } });
    const localized = {
      ...options,
      email: {
        ...options.email,
        subjectRegistry: Object.fromEntries([
          ['invoice-issued', (_c: Record<string, unknown>, t?: (k: string) => string): string => t?.('s.k') ?? ''],
        ]),
        messages,
        resolveDefaultLanguage: () => 'de',
      },
    };
    const service = new EmailDeliveryService(
      emailService as never,
      templateRenderer as never,
      deliveriesRepository as never,
      localized,
      settings,
    );
    const base = {
      eventId: 'e',
      eventType: 'invoice.issued',
      scopeKey: 'default',
      to: 'a@example.com',
      templateKey: 'invoice-issued',
      templateContext: {},
      attempt: 1,
    };

    await service.deliver(base);
    expect(emailService.sendOrThrow).toHaveBeenLastCalledWith(expect.objectContaining({ subject: 'Hallo' }));
    expect(templateRenderer.render).toHaveBeenLastCalledWith(['/tmp'], 'invoice-issued', expect.anything(), {
      messages,
      language: 'de',
    });

    await service.deliver({ ...base, language: 'en' });
    expect(emailService.sendOrThrow).toHaveBeenLastCalledWith(expect.objectContaining({ subject: 'Hello' }));
  });
});
