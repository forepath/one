import type {
  InventoryArticleResponseDto,
  InventoryMovementResponseDto,
  InventoryLendingResponseDto,
  InventoryWithdrawalRequestResponseDto,
} from '../../inventory/dto/inventory.dto';

export function toArticleWebhookPayload(article: InventoryArticleResponseDto): Record<string, unknown> {
  return {
    id: article.id,
    articleNumber: article.articleNumber,
    name: article.name,
    ean: article.ean,
    unit: article.unit,
    supplierId: article.supplierId,
    currency: article.currency,
    taxCategory: article.taxCategory,
    reorderPoint: article.reorderPoint,
    reorderQuantity: article.reorderQuantity,
    isActive: article.isActive,
    serialTracking: article.serialTracking,
    totalQuantity: article.totalQuantity,
    lentQuantity: article.lentQuantity,
    lowStock: article.lowStock,
    createdAt: article.createdAt,
    updatedAt: article.updatedAt,
  };
}

/** Stock movement: no performer email, borrower, reference, note or serial numbers (count only). */
export function toInventoryMovementWebhookPayload(movement: InventoryMovementResponseDto): Record<string, unknown> {
  return {
    id: movement.id,
    type: movement.type,
    documentNumber: movement.documentNumber,
    articleId: movement.articleId,
    articleNumber: movement.articleNumber,
    unit: movement.unit,
    quantity: movement.quantity,
    reason: movement.reason,
    sourceCompartmentId: movement.source?.compartmentId ?? null,
    targetCompartmentId: movement.target?.compartmentId ?? null,
    sourceQuantityAfter: movement.sourceQuantityAfter,
    targetQuantityAfter: movement.targetQuantityAfter,
    withdrawalRequestId: movement.withdrawalRequestId,
    lendingId: movement.lendingId,
    serialNumberCount: movement.serialNumbers?.length ?? 0,
    hasPdf: movement.hasPdf,
    createdAt: movement.createdAt,
  };
}

/** Lending: the borrower only as user id and kind (no name, email or customer number). */
export function toInventoryLendingWebhookPayload(lending: InventoryLendingResponseDto): Record<string, unknown> {
  return {
    id: lending.id,
    status: lending.status,
    overdue: lending.overdue,
    documentNumber: lending.documentNumber,
    articleId: lending.article?.id ?? null,
    quantity: lending.quantity,
    returnedQuantity: lending.returnedQuantity,
    outstandingQuantity: lending.outstandingQuantity,
    borrowerUserId: lending.borrower?.userId ?? null,
    borrowerKind: lending.borrower?.kind ?? null,
    sourceCompartmentId: lending.source?.compartmentId ?? null,
    dueDate: lending.dueDate,
    movementIds: [...(lending.movementIds ?? [])],
    createdAt: lending.createdAt,
    returnedAt: lending.returnedAt,
  };
}

/** Withdrawal request: no customer email, source label or decision note. */
export function toWithdrawalRequestWebhookPayload(
  request: InventoryWithdrawalRequestResponseDto,
): Record<string, unknown> {
  return {
    id: request.id,
    status: request.status,
    kind: request.kind,
    sourceType: request.sourceType,
    articleId: request.article?.id ?? null,
    quantity: request.quantity,
    userId: request.userId,
    offerId: request.offerId,
    invoiceId: request.invoiceId,
    subscriptionId: request.subscriptionId,
    articleOrderId: request.articleOrderId ?? null,
    lendingId: request.lendingId ?? null,
    decidedAt: request.decidedAt,
    movementIds: [...(request.movementIds ?? [])],
    createdAt: request.createdAt,
  };
}
