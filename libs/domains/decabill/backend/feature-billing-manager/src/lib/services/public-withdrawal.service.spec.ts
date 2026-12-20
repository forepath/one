import { createHash } from 'crypto';

import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';

import { ProvisioningStatus } from '../entities/subscription-item.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';

import { PublicWithdrawalService } from './public-withdrawal.service';

describe('PublicWithdrawalService', () => {
  const subscriptionsRepository = {
    findByNumberWithBillingProfile: jest.fn(),
  };
  const subscriptionItemsRepository = {
    findBySubscription: jest.fn(),
  };
  const publicWithdrawalRequestsRepository = {
    findActivePendingBySubscriptionId: jest.fn(),
    invalidateExpiredOrConfirmedForSubscription: jest.fn(),
    createRequest: jest.fn(),
    findPendingById: jest.fn(),
    markCodeVerified: jest.fn(),
    markConfirmed: jest.fn(),
    registerFailedCodeAttempt: jest.fn(),
    createArticleOrderRequest: jest.fn(),
    findActivePendingByArticleOrderId: jest.fn(),
    invalidateExpiredForArticleOrder: jest.fn(),
  };
  const articleOrdersRepository = { findByNumber: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const articleOrderWithdrawal = { withdraw: jest.fn() };
  const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
  const subscriptionService = {
    executeWithdrawal: jest.fn(),
  };
  const billingIssuerConfig = {
    getConfig: jest.fn(),
  };
  const billingEmailPublisher = {
    publishWithdrawalConfirmation: jest.fn(),
  };
  let service: PublicWithdrawalService;
  const baseDto = {
    subscriptionNumber: 'SUB-000001',
    customerName: 'Jane Doe',
    email: 'billing@example.com',
    company: 'Acme GmbH',
    orderedOn: '2024-01-10',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new PublicWithdrawalService(
      subscriptionsRepository as never,
      subscriptionItemsRepository as never,
      publicWithdrawalRequestsRepository as never,
      subscriptionService as never,
      billingIssuerConfig as never,
      billingEmailPublisher as never,
      articleOrdersRepository as never,
      customerProfilesRepository as never,
      articleOrderWithdrawal as never,
    );

    subscriptionsRepository.findByNumberWithBillingProfile.mockResolvedValue({
      subscription: { id: 'sub-1', createdAt: new Date('2024-01-10T12:00:00Z') },
      profile: {
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme GmbH',
        email: 'billing@example.com',
      },
    });
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([]);
  });

  it('returns addressee from billing issuer config', () => {
    billingIssuerConfig.getConfig.mockReturnValue({
      name: 'Acme GmbH',
      vatId: 'DE123',
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'legal@acme.example',
    });

    expect(service.getAddressee()).toEqual({
      name: 'Acme GmbH',
      lines: ['Street 1', '10115 Berlin', 'Germany'],
      vatId: 'DE123',
      email: 'legal@acme.example',
    });
  });

  it('throws when addressee config is incomplete', () => {
    billingIssuerConfig.getConfig.mockReturnValue({
      name: '',
      vatId: '',
      addressLine1: '',
      postalCode: '',
      city: '',
      country: 'DE',
    });

    expect(() => service.getAddressee()).toThrow(ServiceUnavailableException);
  });

  it('creates a new request and sends email', async () => {
    publicWithdrawalRequestsRepository.findActivePendingBySubscriptionId.mockResolvedValue(null);
    publicWithdrawalRequestsRepository.createRequest.mockResolvedValue({ id: 'req-1' });

    const result = await service.requestWithdrawal(baseDto);

    expect(publicWithdrawalRequestsRepository.createRequest).toHaveBeenCalled();
    expect(billingEmailPublisher.publishWithdrawalConfirmation).toHaveBeenCalled();
    expect(result).toEqual({
      requestId: 'req-1',
      resumed: false,
      resumeStep: 'code',
      message: 'Check your email for a confirmation code.',
    });
  });

  it('resumes active pending request without sending email', async () => {
    publicWithdrawalRequestsRepository.findActivePendingBySubscriptionId.mockResolvedValue({
      id: 'req-existing',
      codeVerifiedAt: null,
    });

    const result = await service.requestWithdrawal(baseDto);

    expect(publicWithdrawalRequestsRepository.createRequest).not.toHaveBeenCalled();
    expect(billingEmailPublisher.publishWithdrawalConfirmation).not.toHaveBeenCalled();
    expect(result.resumed).toBe(true);
    expect(result.resumeStep).toBe('code');
  });

  it('resumes a code-verified request at the code step (the code is needed again)', async () => {
    publicWithdrawalRequestsRepository.findActivePendingBySubscriptionId.mockResolvedValue({
      id: 'req-existing',
      codeVerifiedAt: new Date(),
    });

    const result = await service.requestWithdrawal(baseDto);

    expect(result.resumeStep).toBe('code');
    expect(result).not.toHaveProperty('confirmationToken');
  });

  it('rejects when profile does not match', async () => {
    await expect(service.requestWithdrawal({ ...baseDto, email: 'wrong@example.com' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects when orderedOn does not match', async () => {
    await expect(service.requestWithdrawal({ ...baseDto, orderedOn: '2024-02-01' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('verifies code and marks request verified', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      confirmationCode: 'ABC123',
    });

    const result = await service.verifyWithdrawalCode({ requestId: 'req-1', code: 'ABC123' });

    expect(result.resumeStep).toBe('acknowledge');
    expect(result.confirmationToken.length).toBeGreaterThanOrEqual(43);
    // Only the hash of the token is stored.
    expect(publicWithdrawalRequestsRepository.markCodeVerified).toHaveBeenCalledWith(
      'req-1',
      expect.any(Date),
      sha256(result.confirmationToken),
    );
  });

  it('counts a wrong code and rejects it', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      confirmationCode: 'ABC123',
      failedCodeAttempts: 1,
    });
    publicWithdrawalRequestsRepository.registerFailedCodeAttempt.mockResolvedValue(2);

    await expect(service.verifyWithdrawalCode({ requestId: 'req-1', code: 'XYZ999' })).rejects.toThrow(
      'Invalid or expired confirmation code',
    );
    expect(publicWithdrawalRequestsRepository.registerFailedCodeAttempt).toHaveBeenCalledWith(
      'req-1',
      expect.any(Date),
      5,
    );
    expect(publicWithdrawalRequestsRepository.markCodeVerified).not.toHaveBeenCalled();
  });

  it('invalidates the request at the fifth wrong code', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      confirmationCode: 'ABC123',
      failedCodeAttempts: 4,
    });
    publicWithdrawalRequestsRepository.registerFailedCodeAttempt.mockResolvedValue(5);

    await expect(service.verifyWithdrawalCode({ requestId: 'req-1', code: 'XYZ999' })).rejects.toThrow(
      /Too many invalid confirmation codes/,
    );
  });

  it('rejects even the right code once the attempts are used up', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      confirmationCode: 'ABC123',
      failedCodeAttempts: 5,
    });

    await expect(service.verifyWithdrawalCode({ requestId: 'req-1', code: 'ABC123' })).rejects.toThrow(
      /Too many invalid confirmation codes/,
    );
    expect(publicWithdrawalRequestsRepository.markCodeVerified).not.toHaveBeenCalled();
  });

  it('requires the code again for an already verified request', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      confirmationCode: 'ABC123',
      codeVerifiedAt: new Date(),
    });
    publicWithdrawalRequestsRepository.registerFailedCodeAttempt.mockResolvedValue(1);

    await expect(service.verifyWithdrawalCode({ requestId: 'req-1', code: 'XYZ999' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects confirm without the confirmation token of the code check', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      subscriptionId: 'sub-1',
      codeVerifiedAt: new Date(),
      confirmationTokenHash: sha256('right-token-right-token-right-token-1234'),
    });

    await expect(
      service.confirmWithdrawal({
        requestId: 'req-1',
        acknowledgeWithdrawal: true,
        confirmationToken: 'wrong-token-wrong-token-wrong-token-1234',
      }),
    ).rejects.toThrow('Invalid or expired confirmation code');
    expect(subscriptionService.executeWithdrawal).not.toHaveBeenCalled();
  });

  it('rejects confirm for a request verified before tokens existed', async () => {
    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      subscriptionId: 'sub-1',
      codeVerifiedAt: new Date(),
      confirmationTokenHash: null,
    });

    await expect(
      service.confirmWithdrawal({
        requestId: 'req-1',
        acknowledgeWithdrawal: true,
        confirmationToken: 'any-token-any-token-any-token-any-token',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('confirms withdrawal after code verification', async () => {
    const confirmationToken = 'right-token-right-token-right-token-1234';

    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      subscriptionId: 'sub-1',
      codeVerifiedAt: new Date(),
      confirmationTokenHash: sha256(confirmationToken),
    });
    subscriptionService.executeWithdrawal.mockResolvedValue({
      subscription: { id: 'sub-1', status: SubscriptionStatus.PENDING_WITHDRAWAL },
    });

    const result = await service.confirmWithdrawal({
      requestId: 'req-1',
      acknowledgeWithdrawal: true,
      confirmationToken,
    });

    expect(subscriptionService.executeWithdrawal).toHaveBeenCalledWith('sub-1');
    expect(publicWithdrawalRequestsRepository.markConfirmed).toHaveBeenCalled();
    expect(result.message).toContain('submitted successfully');
  });

  it('maps withdrawal policy failure to user-facing message', async () => {
    const confirmationToken = 'right-token-right-token-right-token-1234';

    publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue({
      id: 'req-1',
      subscriptionId: 'sub-1',
      codeVerifiedAt: new Date(),
      confirmationTokenHash: sha256(confirmationToken),
    });
    subscriptionService.executeWithdrawal.mockRejectedValue(
      new BadRequestException('Statutory withdrawal is not available'),
    );

    await expect(
      service.confirmWithdrawal({ requestId: 'req-1', acknowledgeWithdrawal: true, confirmationToken }),
    ).rejects.toThrow('Withdrawal is not permitted for this subscription.');
  });

  it('validates receivedOn when deployed', async () => {
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([
      {
        provisioningStatus: ProvisioningStatus.ACTIVE,
        provisionedAt: new Date('2024-02-01T08:00:00Z'),
        createdAt: new Date('2024-02-01T08:00:00Z'),
      },
    ]);

    await expect(service.requestWithdrawal({ ...baseDto, receivedOn: '2024-03-01' })).rejects.toThrow(
      BadRequestException,
    );
  });
  describe('article orders', () => {
    const orderDto = {
      targetType: 'article_order' as const,
      orderNumber: 'ord-2026-00001',
      customerName: 'Jane Doe',
      email: 'billing@example.com',
      orderedOn: '2026-12-09',
    };

    beforeEach(() => {
      articleOrdersRepository.findByNumber.mockResolvedValue({
        id: 'order-1',
        userId: 'user-1',
        createdAt: new Date('2026-12-09T10:00:00Z'),
      });
      customerProfilesRepository.findByUserId.mockResolvedValue({
        firstName: 'Jane',
        lastName: 'Doe',
        company: 'Acme GmbH',
        email: 'billing@example.com',
      });
      publicWithdrawalRequestsRepository.createArticleOrderRequest.mockResolvedValue({ id: 'req-o' });
    });

    it('matches the order by number, name, e-mail and order date and e-mails a code', async () => {
      const result = await service.requestWithdrawal(orderDto);

      expect(articleOrdersRepository.findByNumber).toHaveBeenCalledWith('ORD-2026-00001');
      expect(publicWithdrawalRequestsRepository.createArticleOrderRequest).toHaveBeenCalledWith(
        'order-1',
        expect.any(String),
        expect.any(Date),
      );
      expect(billingEmailPublisher.publishWithdrawalConfirmation).toHaveBeenCalledWith(
        'billing@example.com',
        expect.any(String),
        expect.any(Date),
        expect.objectContaining({ firstName: 'Jane' }),
      );
      expect(result).toEqual(expect.objectContaining({ requestId: 'req-o', resumeStep: 'code' }));
      expect(subscriptionsRepository.findByNumberWithBillingProfile).not.toHaveBeenCalled();
    });

    it.each<[string, () => unknown, Record<string, string>]>([
      ['an unknown number', () => articleOrdersRepository.findByNumber.mockResolvedValue(null), {}],
      ['another name', () => undefined, { customerName: 'John Doe' }],
      ['another order date', () => undefined, { orderedOn: '2026-12-08' }],
    ])('answers one generic error for %s', async (_case, arrange, overrides) => {
      arrange();

      await expect(service.requestWithdrawal({ ...orderDto, ...overrides })).rejects.toThrow(
        'We could not find an order matching the details provided.',
      );
      expect(publicWithdrawalRequestsRepository.createArticleOrderRequest).not.toHaveBeenCalled();
    });

    it('resumes a pending request (the code is needed again)', async () => {
      publicWithdrawalRequestsRepository.findActivePendingByArticleOrderId.mockResolvedValue({ id: 'req-old' });

      await expect(service.requestWithdrawal(orderDto)).resolves.toEqual(
        expect.objectContaining({ requestId: 'req-old', resumed: true, resumeStep: 'code' }),
      );
    });

    it('confirms with the order withdrawal and maps refusals to one message', async () => {
      const token = 'token-1';
      const request = {
        id: 'req-o',
        articleOrderId: 'order-1',
        subscriptionId: null,
        codeVerifiedAt: new Date(),
        failedCodeAttempts: 0,
        confirmationTokenHash: sha256(token),
      };

      publicWithdrawalRequestsRepository.findPendingById.mockResolvedValue(request);
      await service.confirmWithdrawal({ requestId: 'req-o', confirmationToken: token, acknowledgeWithdrawal: true });
      expect(articleOrderWithdrawal.withdraw).toHaveBeenCalledWith('order-1', { source: 'public' });
      expect(subscriptionService.executeWithdrawal).not.toHaveBeenCalled();
      expect(publicWithdrawalRequestsRepository.markConfirmed).toHaveBeenCalledWith('req-o', expect.any(Date));

      articleOrderWithdrawal.withdraw.mockRejectedValue(new BadRequestException('Fulfilment has started'));
      await expect(
        service.confirmWithdrawal({ requestId: 'req-o', confirmationToken: token, acknowledgeWithdrawal: true }),
      ).rejects.toThrow('Withdrawal is not possible for this order anymore');
    });
  });
});
