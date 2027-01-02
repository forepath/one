import { createHash, randomBytes, timingSafeEqual } from 'crypto';

import { ISSUER_PROFILES, type IssuerProfilesApi } from '@decabill/platform-api';
import {
  Inject,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';

import { computePublicWithdrawalExpiresAt } from '../constants/public-withdrawal.config';
import type { ConfirmPublicWithdrawalDto } from '../dto/confirm-public-withdrawal.dto';
import type {
  PublicWithdrawalAddresseeDto,
  PublicWithdrawalConfirmResponseDto,
  PublicWithdrawalRequestResponseDto,
  PublicWithdrawalResumeStep,
  PublicWithdrawalVerifyCodeResponseDto,
} from '../dto/public-withdrawal-response.dto';
import type { RequestPublicWithdrawalDto } from '../dto/request-public-withdrawal.dto';
import type { VerifyPublicWithdrawalCodeDto } from '../dto/verify-public-withdrawal-code.dto';
import { PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS } from '../entities/public-withdrawal-request.entity';
import { SubscriptionsEmailsService } from '../notifications/subscriptions/subscriptions-emails.service';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { PublicWithdrawalRequestsRepository } from '../repositories/public-withdrawal-requests.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { ArticleOrdersRepository } from '../shop/repositories/article-orders.repository';
import { ArticleOrderWithdrawalService } from '../shop/services/article-order-withdrawal.service';
import {
  isBillingIssuerConfiguredForPublicDisplay,
  mapBillingIssuerToAddressee,
} from '../utils/billing-issuer-addressee.utils';
import {
  isValidSubscriptionNumber,
  matchesCustomerProfile,
  normalizeSubscriptionNumber,
  PUBLIC_WITHDRAWAL_MATCH_ERROR,
} from '../utils/customer-profile-match.utils';
import { matchesSubscriptionDates, toUtcCalendarDate } from '../utils/subscription-date-match.utils';
import {
  generateWithdrawalConfirmationCode,
  validateWithdrawalConfirmationCode,
} from '../utils/withdrawal-confirmation-code.utils';

import { SubscriptionService } from './subscription.service';

const INVALID_CODE_MESSAGE = 'Invalid or expired confirmation code';
const WITHDRAWAL_NOT_PERMITTED_MESSAGE = 'Withdrawal is not permitted for this subscription.';
const ORDER_WITHDRAWAL_NOT_PERMITTED_MESSAGE =
  'Withdrawal is not possible for this order anymore: its fulfilment has started or it is closed.';

export const PUBLIC_ORDER_WITHDRAWAL_MATCH_ERROR = 'We could not find an order matching the details provided.';
const ADDRESSEE_UNAVAILABLE_MESSAGE = 'Withdrawal addressee information is temporarily unavailable.';
const TOO_MANY_ATTEMPTS_MESSAGE = 'Too many invalid confirmation codes. Please start a new withdrawal request.';

/** SHA-256 (hex) of a confirmation token; only the hash is stored. */
function hashConfirmationToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function confirmationTokenMatches(token: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !token) {
    return false;
  }

  const actual = Buffer.from(hashConfirmationToken(token), 'utf8');
  const expected = Buffer.from(storedHash, 'utf8');

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

@Injectable()
export class PublicWithdrawalService {
  private readonly logger = new Logger(PublicWithdrawalService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly publicWithdrawalRequestsRepository: PublicWithdrawalRequestsRepository,
    private readonly subscriptionService: SubscriptionService,
    @Inject(ISSUER_PROFILES) private readonly billingIssuerConfig: IssuerProfilesApi,
    private readonly billingEmailPublisher: SubscriptionsEmailsService,
    @Optional() private readonly articleOrdersRepository?: ArticleOrdersRepository,
    @Optional() private readonly customerProfilesRepository?: CustomerProfilesRepository,
    @Optional() private readonly articleOrderWithdrawal?: ArticleOrderWithdrawalService,
  ) {}

  getAddressee(): PublicWithdrawalAddresseeDto {
    const issuer = this.billingIssuerConfig.getConfig();

    if (!isBillingIssuerConfiguredForPublicDisplay(issuer)) {
      throw new ServiceUnavailableException(ADDRESSEE_UNAVAILABLE_MESSAGE);
    }

    return mapBillingIssuerToAddressee(issuer)!;
  }

  async requestWithdrawal(dto: RequestPublicWithdrawalDto): Promise<PublicWithdrawalRequestResponseDto> {
    if (dto.targetType === 'article_order') {
      return await this.requestArticleOrderWithdrawal(dto);
    }

    const subscriptionNumber = normalizeSubscriptionNumber(dto.subscriptionNumber ?? '');

    if (!isValidSubscriptionNumber(subscriptionNumber)) {
      throw new BadRequestException(PUBLIC_WITHDRAWAL_MATCH_ERROR);
    }

    const match = await this.subscriptionsRepository.findByNumberWithBillingProfile(subscriptionNumber);

    if (!match) {
      throw new BadRequestException(PUBLIC_WITHDRAWAL_MATCH_ERROR);
    }

    const items = await this.subscriptionItemsRepository.findBySubscription(match.subscription.id);

    if (
      !matchesCustomerProfile(match.profile, {
        customerName: dto.customerName,
        email: dto.email,
        company: dto.company,
      }) ||
      !matchesSubscriptionDates(match.subscription, items, {
        orderedOn: dto.orderedOn,
        receivedOn: dto.receivedOn,
      })
    ) {
      throw new BadRequestException(PUBLIC_WITHDRAWAL_MATCH_ERROR);
    }

    const now = new Date();
    const activePending = await this.publicWithdrawalRequestsRepository.findActivePendingBySubscriptionId(
      match.subscription.id,
      now,
    );

    // Resuming never skips the code: the request id alone is useless without the emailed code (limited attempts), and
    // only a successful code check hands out the confirmation token `confirm` needs.
    if (activePending) {
      const resumeStep: PublicWithdrawalResumeStep = 'code';

      return {
        requestId: activePending.id,
        resumed: true,
        resumeStep,
        message: 'Enter the confirmation code from your email to continue.',
      };
    }

    await this.publicWithdrawalRequestsRepository.invalidateExpiredOrConfirmedForSubscription(
      match.subscription.id,
      now,
    );

    const code = generateWithdrawalConfirmationCode();
    const expiresAt = computePublicWithdrawalExpiresAt(now);
    const request = await this.publicWithdrawalRequestsRepository.createRequest(match.subscription.id, code, expiresAt);
    const profileEmail = match.profile.email?.trim();

    if (profileEmail) {
      await this.billingEmailPublisher.publishWithdrawalConfirmation(profileEmail, code, expiresAt, match.profile);
    }

    return {
      requestId: request.id,
      resumed: false,
      resumeStep: 'code',
      message: 'Check your email for a confirmation code.',
    };
  }

  /**
   * Article orders: matched by order number, the customer's name / e-mail (/ company) and the order date (the goods
   * were not received yet: withdrawal is possible until fulfilment started, checked when confirming). Same code flow.
   */
  private async requestArticleOrderWithdrawal(
    dto: RequestPublicWithdrawalDto,
  ): Promise<PublicWithdrawalRequestResponseDto> {
    const orderNumber = (dto.orderNumber ?? '').trim().toUpperCase();
    const order = orderNumber ? await this.articleOrdersRepository?.findByNumber(orderNumber) : null;
    const profile = order ? await this.customerProfilesRepository?.findByUserId(order.userId) : null;

    if (
      !order ||
      !profile ||
      !matchesCustomerProfile(profile, { customerName: dto.customerName, email: dto.email, company: dto.company }) ||
      toUtcCalendarDate(order.createdAt) !== dto.orderedOn
    ) {
      throw new BadRequestException(PUBLIC_ORDER_WITHDRAWAL_MATCH_ERROR);
    }

    const now = new Date();
    const activePending = await this.publicWithdrawalRequestsRepository.findActivePendingByArticleOrderId(
      order.id,
      now,
    );

    if (activePending) {
      return {
        requestId: activePending.id,
        resumed: true,
        resumeStep: 'code',
        message: 'Enter the confirmation code from your email to continue.',
      };
    }

    await this.publicWithdrawalRequestsRepository.invalidateExpiredForArticleOrder(order.id, now);

    const code = generateWithdrawalConfirmationCode();
    const expiresAt = computePublicWithdrawalExpiresAt(now);
    const request = await this.publicWithdrawalRequestsRepository.createArticleOrderRequest(order.id, code, expiresAt);
    const profileEmail = profile.email?.trim();

    if (profileEmail) {
      await this.billingEmailPublisher.publishWithdrawalConfirmation(profileEmail, code, expiresAt, profile);
    }

    return {
      requestId: request.id,
      resumed: false,
      resumeStep: 'code',
      message: 'Check your email for a confirmation code.',
    };
  }

  async verifyWithdrawalCode(dto: VerifyPublicWithdrawalCodeDto): Promise<PublicWithdrawalVerifyCodeResponseDto> {
    const now = new Date();
    const request = await this.publicWithdrawalRequestsRepository.findPendingById(dto.requestId, now);

    if (!request) {
      throw new BadRequestException(INVALID_CODE_MESSAGE);
    }

    if ((request.failedCodeAttempts ?? 0) >= PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS) {
      throw new BadRequestException(TOO_MANY_ATTEMPTS_MESSAGE);
    }

    const normalizedCode = dto.code.trim().toUpperCase();

    // Also when the code was verified before (resumed request): every token needs the code again.
    if (!validateWithdrawalConfirmationCode(normalizedCode, request.confirmationCode)) {
      const attempts = await this.publicWithdrawalRequestsRepository.registerFailedCodeAttempt(
        request.id,
        now,
        PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS,
      );

      if (attempts >= PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS) {
        this.logger.warn(`Public withdrawal request ${request.id} invalidated after ${attempts} invalid codes`);

        throw new BadRequestException(TOO_MANY_ATTEMPTS_MESSAGE);
      }

      throw new BadRequestException(INVALID_CODE_MESSAGE);
    }

    const confirmationToken = randomBytes(32).toString('base64url');

    await this.publicWithdrawalRequestsRepository.markCodeVerified(
      request.id,
      now,
      hashConfirmationToken(confirmationToken),
    );

    return {
      resumeStep: 'acknowledge',
      confirmationToken,
      message: 'Confirmation code accepted. Please acknowledge your withdrawal.',
    };
  }

  async confirmWithdrawal(dto: ConfirmPublicWithdrawalDto): Promise<PublicWithdrawalConfirmResponseDto> {
    const now = new Date();
    const request = await this.publicWithdrawalRequestsRepository.findPendingById(dto.requestId, now);

    if (
      !request ||
      !request.codeVerifiedAt ||
      (request.failedCodeAttempts ?? 0) >= PUBLIC_WITHDRAWAL_MAX_CODE_ATTEMPTS ||
      !confirmationTokenMatches(dto.confirmationToken, request.confirmationTokenHash)
    ) {
      throw new BadRequestException(INVALID_CODE_MESSAGE);
    }

    try {
      if (request.articleOrderId) {
        if (!this.articleOrderWithdrawal) {
          throw new BadRequestException(ORDER_WITHDRAWAL_NOT_PERMITTED_MESSAGE);
        }

        await this.articleOrderWithdrawal.withdraw(request.articleOrderId, { source: 'public' });
      } else {
        await this.subscriptionService.executeWithdrawal(request.subscriptionId!);
      }
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof ConflictException) {
        throw new BadRequestException(
          request.articleOrderId ? ORDER_WITHDRAWAL_NOT_PERMITTED_MESSAGE : WITHDRAWAL_NOT_PERMITTED_MESSAGE,
        );
      }

      throw error;
    }

    await this.publicWithdrawalRequestsRepository.markConfirmed(request.id, now);

    return {
      message: 'Your statutory withdrawal has been submitted successfully.',
    };
  }
}
