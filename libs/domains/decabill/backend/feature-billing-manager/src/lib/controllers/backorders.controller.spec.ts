import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { DunningOrderGateService } from '../dunning/services/dunning-order-gate.service';
import { BackorderStatus } from '../entities/backorder.entity';
import { BACKORDER_RETRY_ENQUEUE } from '../queue/backorder-retry-enqueue.token';
import { BackordersRepository } from '../repositories/backorders.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { BackorderService } from '../services/backorder.service';
import { ServiceSuspensionService } from '../services/service-suspension.service';

import { BackordersController } from './backorders.controller';

describe('BackordersController', () => {
  let controller: BackordersController;
  let backorderService: jest.Mocked<
    Pick<BackorderService, 'listForUser' | 'retry' | 'cancel' | 'mapManyToResponses' | 'mapToResponse'>
  >;
  let backordersRepository: jest.Mocked<Pick<BackordersRepository, 'findByIdOrThrow' | 'markQueuedForRetry'>>;
  let servicePlansRepository: { findById: jest.Mock };
  let dunningOrderGate: { assertCustomerMayOrder: jest.Mock };
  let serviceSuspension: { assertCustomerHasNoSuspendedService: jest.Mock };
  let backorderRetryEnqueue: { enqueueRetry: jest.Mock };
  const backorderId = '22222222-2222-4222-8222-222222222222';
  const userId = 'user-1';
  const otherUserId = 'user-2';
  const reqWithUser = { user: { id: userId, roles: ['user'] } };
  const reqWithAdmin = { user: { id: 'admin-1', roles: ['admin'] } };
  const backorderOwnedByUser = {
    id: backorderId,
    userId,
    serviceTypeId: 'st-1',
    planId: 'plan-1',
    status: BackorderStatus.PENDING,
    requestedConfigSnapshot: {},
    providerErrors: {},
    preferredAlternatives: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const backorderOwnedByOther = {
    ...backorderOwnedByUser,
    userId: otherUserId,
  };

  beforeEach(async () => {
    backorderService = {
      listForUser: jest.fn().mockResolvedValue([]),
      mapManyToResponses: jest.fn().mockResolvedValue([]),
      mapToResponse: jest.fn((row) =>
        Promise.resolve({
          id: row.id,
          userId: row.userId,
          serviceTypeId: row.serviceTypeId,
          planId: row.planId,
          status: row.status,
          failureReason: row.failureReason,
          requestedConfigSnapshot: row.requestedConfigSnapshot ?? {},
          providerErrors: row.providerErrors ?? {},
          preferredAlternatives: row.preferredAlternatives ?? {},
          retryAfter: row.retryAfter,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        }),
      ),
      retry: jest.fn().mockResolvedValue(backorderOwnedByUser),
      cancel: jest.fn().mockResolvedValue({ ...backorderOwnedByUser, status: BackorderStatus.CANCELLED }),
    };
    backordersRepository = {
      findByIdOrThrow: jest.fn().mockResolvedValue(backorderOwnedByUser),
      markQueuedForRetry: jest.fn().mockResolvedValue(true),
    };
    servicePlansRepository = { findById: jest.fn().mockResolvedValue({ id: 'plan-1', isActive: true }) };
    dunningOrderGate = { assertCustomerMayOrder: jest.fn().mockResolvedValue(undefined) };
    serviceSuspension = { assertCustomerHasNoSuspendedService: jest.fn().mockResolvedValue(undefined) };
    backorderRetryEnqueue = { enqueueRetry: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      controllers: [BackordersController],
      providers: [
        { provide: BackorderService, useValue: backorderService },
        { provide: BackordersRepository, useValue: backordersRepository },
        { provide: ServicePlansRepository, useValue: servicePlansRepository },
        { provide: DunningOrderGateService, useValue: dunningOrderGate },
        { provide: ServiceSuspensionService, useValue: serviceSuspension },
        { provide: BACKORDER_RETRY_ENQUEUE, useValue: backorderRetryEnqueue },
      ],
    }).compile();

    controller = moduleRef.get(BackordersController);
  });

  describe('list', () => {
    it('returns backorders for authenticated user', async () => {
      backorderService.listForUser.mockResolvedValue([backorderOwnedByUser] as never);
      backorderService.mapManyToResponses.mockResolvedValue([
        { ...backorderOwnedByUser, periodTotalPrice: 12.5 },
      ] as never);
      const result = await controller.list(10, 0, undefined, reqWithUser as never);

      expect(backorderService.listForUser).toHaveBeenCalledWith(userId, 10, 0, undefined, undefined);
      expect(backorderService.mapManyToResponses).toHaveBeenCalledWith([backorderOwnedByUser]);
      expect(result).toHaveLength(1);
      expect(result[0].periodTotalPrice).toBe(12.5);
    });

    it("pages the caller's own backorders filtered by status (limit capped at 100)", async () => {
      backorderService.listForUser.mockResolvedValue([] as never);
      backorderService.mapManyToResponses.mockResolvedValue([] as never);

      await controller.list(5000, 26, 'acme', reqWithUser as never, 'pending, retrying');

      expect(backorderService.listForUser).toHaveBeenCalledWith(userId, 100, 26, 'acme', ['pending', 'retrying']);
    });

    it('rejects unknown status filters', async () => {
      await expect(controller.list(10, 0, undefined, reqWithUser as never, 'bogus')).rejects.toThrow(
        BadRequestException,
      );
      expect(backorderService.listForUser).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when user not authenticated', async () => {
      await expect(controller.list(10, 0, undefined, {} as never)).rejects.toThrow(BadRequestException);
      expect(backorderService.listForUser).not.toHaveBeenCalled();
    });
  });

  describe('retry', () => {
    it('queues the retry job for the customer instead of provisioning inline', async () => {
      const queued = { ...backorderOwnedByUser, status: BackorderStatus.RETRYING };

      backordersRepository.findByIdOrThrow.mockResolvedValueOnce(backorderOwnedByUser as never);
      backordersRepository.findByIdOrThrow.mockResolvedValueOnce(queued as never);

      const result = await runWithTenantId('acme', () =>
        controller.retry(backorderId, {} as never, reqWithUser as never),
      );

      expect(dunningOrderGate.assertCustomerMayOrder).toHaveBeenCalledWith(userId);
      expect(serviceSuspension.assertCustomerHasNoSuspendedService).toHaveBeenCalledWith(userId);
      expect(backordersRepository.markQueuedForRetry).toHaveBeenCalledWith(backorderId);
      expect(backorderRetryEnqueue.enqueueRetry).toHaveBeenCalledWith({ tenantId: 'acme', backorderId });
      expect(backorderService.retry).not.toHaveBeenCalled();
      expect(result.status).toBe(BackorderStatus.RETRYING);
    });

    it('rejects a customer retry while orders are blocked by dunning', async () => {
      dunningOrderGate.assertCustomerMayOrder.mockRejectedValue(new ForbiddenException('blocked'));

      await expect(controller.retry(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(
        ForbiddenException,
      );
      expect(backorderRetryEnqueue.enqueueRetry).not.toHaveBeenCalled();
    });

    it('rejects a customer retry while a service of the customer is suspended', async () => {
      serviceSuspension.assertCustomerHasNoSuspendedService.mockRejectedValue(new ForbiddenException('suspended'));

      await expect(controller.retry(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(
        ForbiddenException,
      );
      expect(backordersRepository.markQueuedForRetry).not.toHaveBeenCalled();
    });

    it('rejects a customer retry for a deactivated plan', async () => {
      servicePlansRepository.findById.mockResolvedValue({ id: 'plan-1', isActive: false });

      await expect(controller.retry(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(
        BadRequestException,
      );
      expect(backorderRetryEnqueue.enqueueRetry).not.toHaveBeenCalled();
    });

    it('answers 409 when the backorder is being fulfilled right now', async () => {
      backordersRepository.markQueuedForRetry.mockResolvedValue(false);
      backordersRepository.findByIdOrThrow.mockResolvedValueOnce(backorderOwnedByUser as never);
      backordersRepository.findByIdOrThrow.mockResolvedValueOnce({
        ...backorderOwnedByUser,
        status: BackorderStatus.FULFILLING,
      } as never);

      await expect(controller.retry(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(ConflictException);
      expect(backorderRetryEnqueue.enqueueRetry).not.toHaveBeenCalled();
    });

    it('retries inline for an admin on their own backorder', async () => {
      backordersRepository.findByIdOrThrow.mockResolvedValue({ ...backorderOwnedByUser, userId: 'admin-1' } as never);

      await controller.retry(backorderId, {} as never, reqWithAdmin as never);

      expect(backorderService.retry).toHaveBeenCalledWith(backorderId, { allowInactivePlan: true });
      expect(backorderRetryEnqueue.enqueueRetry).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when user not authenticated', async () => {
      await expect(controller.retry(backorderId, {} as never, {} as never)).rejects.toThrow(BadRequestException);
      expect(backorderService.retry).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when backorder belongs to another user and caller is not admin', async () => {
      backordersRepository.findByIdOrThrow.mockResolvedValue(backorderOwnedByOther as never);

      await expect(controller.retry(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(
        ForbiddenException,
      );
      expect(backorderService.retry).not.toHaveBeenCalled();
    });

    it('allows admin to retry another user backorder', async () => {
      backordersRepository.findByIdOrThrow.mockResolvedValue(backorderOwnedByOther as never);
      backorderService.retry.mockResolvedValue(backorderOwnedByOther as never);

      const result = await controller.retry(backorderId, {} as never, reqWithAdmin as never);

      expect(backorderService.retry).toHaveBeenCalledWith(backorderId, { allowInactivePlan: true });
      expect(result.userId).toBe(otherUserId);
    });

    it('throws NotFoundException when backorder does not exist', async () => {
      backordersRepository.findByIdOrThrow.mockRejectedValue(new NotFoundException('Backorder not found'));
      await expect(controller.retry(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(NotFoundException);
      expect(backorderService.retry).not.toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    it('cancels when backorder belongs to user', async () => {
      const result = await controller.cancel(backorderId, {} as never, reqWithUser as never);

      expect(backordersRepository.findByIdOrThrow).toHaveBeenCalledWith(backorderId);
      expect(backorderService.cancel).toHaveBeenCalledWith(backorderId);
      expect(backorderService.mapToResponse).toHaveBeenCalled();
      expect(result.status).toBe(BackorderStatus.CANCELLED);
    });

    it('throws BadRequestException when user not authenticated', async () => {
      await expect(controller.cancel(backorderId, {} as never, {} as never)).rejects.toThrow(BadRequestException);
      expect(backorderService.cancel).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when backorder belongs to another user and caller is not admin', async () => {
      backordersRepository.findByIdOrThrow.mockResolvedValue(backorderOwnedByOther as never);

      await expect(controller.cancel(backorderId, {} as never, reqWithUser as never)).rejects.toThrow(
        ForbiddenException,
      );
      expect(backorderService.cancel).not.toHaveBeenCalled();
    });

    it('allows admin to cancel another user backorder', async () => {
      backordersRepository.findByIdOrThrow.mockResolvedValue(backorderOwnedByOther as never);
      backorderService.cancel.mockResolvedValue({
        ...backorderOwnedByOther,
        status: BackorderStatus.CANCELLED,
      } as never);

      const result = await controller.cancel(backorderId, {} as never, reqWithAdmin as never);

      expect(backorderService.cancel).toHaveBeenCalledWith(backorderId);
      expect(result.status).toBe(BackorderStatus.CANCELLED);
    });
  });
});
