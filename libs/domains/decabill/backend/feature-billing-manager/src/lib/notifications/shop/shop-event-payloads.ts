import type { ArticleOrderResponseDto } from '../../shop/dto/shop.dto';

/**
 * Thin article order payload: ids, number, status, amounts, article references and the customer's references (no
 * delivery address). The order reference is a business identifier integrations match on (documented exception).
 */
export function toArticleOrderWebhookPayload(order: ArticleOrderResponseDto): Record<string, unknown> {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    userId: order.userId,
    status: order.status,
    currency: order.currency,
    totalNet: order.totalNet,
    shippingNet: order.shippingNet,
    invoiceId: order.invoiceId,
    confirmedAt: order.confirmedAt,
    closedAt: order.closedAt,
    customerReferences: order.customerReferences ?? null,
    lines: order.lines.map((line) => ({
      articleId: line.articleId,
      articleNumber: line.articleNumber,
      quantity: line.quantity,
      unitPriceNet: line.unitPriceNet,
      withdrawalRequestId: line.withdrawalRequestId,
    })),
    createdAt: order.createdAt,
  };
}
