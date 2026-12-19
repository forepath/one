import { BadRequestException, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import { InventoryWithdrawalRequestsService } from '../../inventory/services/inventory-withdrawal-requests.service';
import { toArticleOrderWebhookPayload } from '../../notifications/billing-notification.payloads';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { InvoiceService } from '../../services/invoice.service';
import { PromotionRedemptionService } from '../../services/promotion-redemption.service';
import { WithdrawalRefundService } from '../../services/withdrawal-refund.service';
import { lineText } from '../../utils/line-text.util';
import { ARTICLE_ORDER_WITHDRAWABLE_STATUSES, ArticleOrderStatus } from '../constants/shop.constants';
import type { ArticleOrderWithdrawalResultDto, ArticleOrderWithdrawResponseDto } from '../dto/shop.dto';
import type { ArticleOrderEntity } from '../entities/article-order.entity';
import { ArticleOrdersRepository } from '../repositories/article-orders.repository';
import { evaluateArticleOrderWithdrawal } from '../utils/article-order-withdrawal.util';

import { ArticleOrdersService } from './article-orders.service';
import { InventoryReservationService } from './inventory-reservation.service';

/** Who withdraws: the customer (account or public form) or an administrator on the customer's behalf. */
export interface ArticleOrderWithdrawalActor {
  source: 'customer' | 'public' | 'admin';
  /** Customer withdrawals: the owner (an order of another customer is "not found"). */
  customerUserId?: string;
  adminUserId?: string;
  note?: string | null;
}

/**
 * Statutory withdrawal of article orders before fulfilment started (no article taken from stock), like the
 * withdrawal of an unprovisioned plan:
 * - the order becomes `withdrawn` (claimed atomically from a withdrawable status);
 * - its pending withdrawal requests are cancelled (stock reservations released);
 * - its invoice: a draft is discarded, an unpaid one voided (void document), a (partly) paid one credited in full
 *   (credit notes per tax rate) with the payment refunded through the processor, like plan withdrawals;
 * - its promotion redemptions are cancelled; `article_order.withdrawn` is published.
 */
@Injectable()
export class ArticleOrderWithdrawalService {
  private readonly logger = new Logger(ArticleOrderWithdrawalService.name);

  constructor(
    private readonly ordersRepository: ArticleOrdersRepository,
    private readonly articleOrders: ArticleOrdersService,
    private readonly withdrawalRequests: InventoryWithdrawalRequestsService,
    private readonly invoiceService: InvoiceService,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly withdrawalRefund: WithdrawalRefundService,
    private readonly notifications: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly reservations: InventoryReservationService,
    @Optional() private readonly promotionRedemptions?: PromotionRedemptionService,
  ) {}

  /** Throws 400 with the reason when the order cannot be withdrawn (closed, or fulfilment started). */
  async assertWithdrawable(order: ArticleOrderEntity): Promise<void> {
    const requests = await this.withdrawalRequests.findForArticleOrders([order.id]);
    const decision = evaluateArticleOrderWithdrawal(order.status, requests);

    if (!decision.canWithdraw) {
      throw new BadRequestException(decision.reason ?? 'Withdrawal is not possible for this order');
    }
  }

  async withdraw(orderId: string, actor: ArticleOrderWithdrawalActor): Promise<ArticleOrderWithdrawResponseDto> {
    const found = await this.ordersRepository.findByIdOrThrow(orderId, actor.customerUserId);
    const withdrawnAt = new Date();
    // Under the reservation lock: a confirmation (which issues the invoice under the same lock) is either done or
    // not started, so the invoice read below is final.
    const order = await this.reservations.withReservationLock(async () => {
      const current = await this.ordersRepository.findByIdOrThrow(found.id);

      await this.assertWithdrawable(current);

      // Claim: a parallel decision or withdrawal finds the order withdrawn already.
      const claimed = await this.ordersRepository.transition(current.id, [...ARTICLE_ORDER_WITHDRAWABLE_STATUSES], {
        status: ArticleOrderStatus.WITHDRAWN,
        withdrawnAt,
        closedAt: withdrawnAt,
        decidedByUserId: actor.adminUserId ?? null,
        decisionNote: actor.note ?? null,
      });

      if (!claimed) {
        throw new ConflictException('The order changed in the meantime');
      }

      // Nothing ships for a withdrawn order: pending requests are cancelled (reservations released).
      await this.withdrawalRequests.cancelPendingFor({ articleOrderId: current.id }, 'Order withdrawn');

      return { ...current, previousStatus: current.status };
    });
    const late = (await this.withdrawalRequests.findForArticleOrders([order.id])).filter(
      (request) => request.status === InventoryWithdrawalRequestStatus.ACCEPTED,
    );

    if (late.length > 0) {
      // A request was accepted in the same moment: the goods left stock, an administrator takes them back.
      await this.auditLog.log({
        process: 'article_order.withdrawn_with_withdrawn_goods',
        level: 'warn',
        message: `Order ${order.orderNumber} was withdrawn while articles were taken from stock: put them back`,
        userId: order.userId,
        context: { orderId: order.id, requestIds: late.map((request) => request.id) },
      });
    }

    const withdrawalResult = await this.settleInvoice(order, withdrawnAt, actor);

    try {
      await this.promotionRedemptions?.cancelForArticleOrder(order.id);
    } catch (error) {
      this.logger.error(`Cancelling the redemptions of ${order.orderNumber} failed: ${(error as Error).message}`);
    }

    await this.auditLog.log({
      process: 'article_order.withdrawn',
      level: 'info',
      message: `Article order ${order.orderNumber} withdrawn (${actor.source})`,
      userId: order.userId,
      invoiceId: order.invoiceId ?? undefined,
      context: {
        orderId: order.id,
        source: actor.source,
        adminUserId: actor.adminUserId ?? null,
        previousStatus: order.previousStatus,
        ...withdrawalResult,
      },
    });

    const response = await this.articleOrders.get(order.id);

    try {
      this.notifications.publish('article_order.withdrawn', toArticleOrderWebhookPayload(response), response.userId);
    } catch (error) {
      this.logger.error(`Publishing article_order.withdrawn failed: ${(error as Error).message}`);
    }

    return { ...response, withdrawalResult };
  }

  /**
   * The order's invoice after a withdrawal. Failures are logged and audited (the withdrawal itself stands: the
   * customer's right does not depend on the bookkeeping); an administrator resolves the invoice then.
   */
  private async settleInvoice(
    order: ArticleOrderEntity,
    withdrawnAt: Date,
    actor: ArticleOrderWithdrawalActor,
  ): Promise<ArticleOrderWithdrawalResultDto> {
    if (!order.invoiceId) {
      return { invoiceOutcome: 'none', paymentRefundStatus: 'not_applicable' };
    }

    try {
      const invoice = await this.invoicesRepository.findById(order.invoiceId);

      if (!invoice || invoice.status === InvoiceStatus.VOID) {
        return { invoiceOutcome: invoice ? 'voided' : 'none', paymentRefundStatus: 'not_applicable' };
      }

      if (invoice.status === InvoiceStatus.DRAFT) {
        await this.invoiceService.discardDraft(invoice.id);
        await this.ordersRepository.update(order.id, { invoiceId: null });

        return { invoiceOutcome: 'discarded', paymentRefundStatus: 'not_applicable' };
      }

      const paid = Number(invoice.totalGross) - Number(invoice.balanceDue);

      if (invoice.status === InvoiceStatus.PAID || invoice.status === InvoiceStatus.CREDITED || paid > 0.004) {
        const result = await this.withdrawalRefund.applyArticleOrderWithdrawalCredit({
          invoice,
          orderId: order.id,
          orderNumber: order.orderNumber,
          taxCategoryByArticle: new Map(
            (order.lines ?? []).map((line) => [line.articleId, line.taxCategory as TaxCategory]),
          ),
          withdrawnAt,
        });

        return {
          invoiceOutcome: 'credited',
          refundGross: result.refundGross,
          creditNoteNumbers: result.creditNoteNumbers,
          paymentRefundStatus: result.paymentRefundStatus,
        };
      }

      await this.invoiceService.voidInvoice(
        invoice.id,
        null,
        actor.adminUserId,
        { articleOrderId: order.id, withdrawal: true },
        // Printed on the void document: in the invoice's language.
        { note: (language) => lineText(language, 'orderWithdrawnNote', { number: order.orderNumber }) },
      );

      return { invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' };
    } catch (error) {
      this.logger.error(
        `Settling the invoice of withdrawn order ${order.orderNumber} failed: ${(error as Error).message}`,
      );
      await this.auditLog.log({
        process: 'article_order.withdraw_invoice_failed',
        level: 'warn',
        message: `Order ${order.orderNumber} was withdrawn, but its invoice could not be voided or credited: resolve it manually`,
        userId: order.userId,
        invoiceId: order.invoiceId,
        context: { orderId: order.id, error: (error as Error).message },
      });

      return { invoiceOutcome: 'none', paymentRefundStatus: 'failed' };
    }
  }
}
