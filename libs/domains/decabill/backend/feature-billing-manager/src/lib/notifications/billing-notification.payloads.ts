import type {
  InventoryArticleResponseDto,
  InventoryLendingResponseDto,
  InventoryMovementResponseDto,
  InventoryWithdrawalRequestResponseDto,
} from '../inventory/dto/inventory.dto';
import type { ShipmentResponseDto } from '../shipments/dto/shipment.dto';
import type { ArticleOrderResponseDto } from '../shop/dto/shop.dto';
import type {
  VehicleAccidentResponseDto,
  VehicleAttachmentResponseDto,
  VehicleFuelEntryResponseDto,
  VehicleLicenceCheckResponseDto,
  VehicleMaintenanceItemResponseDto,
  VehicleMaintenanceRecordResponseDto,
  VehicleResponseDto,
  VehicleTripResponseDto,
} from '../vehicles/dto/vehicle.dto';

/**
 * Allowlist webhook payload mappers of the fleet and inventory events: identifiers, states, quantities and amounts
 * only. Never names, emails, addresses, coordinates, licence plates, VINs, licence numbers, serial numbers or free text
 * (notes, purposes, descriptions, captions, file names); user references stay as user ids.
 */

function iso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : value;
}

/** Licence plates and VINs identify the keeper; the internal vehicle number is the reference. */
export function toVehicleWebhookPayload(vehicle: VehicleResponseDto): Record<string, unknown> {
  return {
    id: vehicle.id,
    vehicleNumber: vehicle.vehicleNumber,
    type: vehicle.type,
    category: vehicle.category,
    fuelType: vehicle.fuelType,
    ownership: vehicle.ownership,
    status: vehicle.status,
    odometerKm: vehicle.odometerKm,
    odometerReadAt: iso(vehicle.odometerReadAt),
    defaultDriverUserId: vehicle.defaultDriverUserId,
    fixedAssetId: vehicle.fixedAssetId,
    inventoryWarehouseId: vehicle.inventoryWarehouseId,
    costCenterId: vehicle.costCenterId,
    createdAt: iso(vehicle.createdAt),
    updatedAt: iso(vehicle.updatedAt),
  };
}

export function toVehicleTripWebhookPayload(trip: VehicleTripResponseDto): Record<string, unknown> {
  return {
    id: trip.id,
    vehicleId: trip.vehicleId,
    vehicleNumber: trip.vehicleNumber,
    sequence: trip.sequence,
    tripType: trip.tripType,
    status: trip.status,
    source: trip.source,
    driverUserId: trip.driverUserId,
    startedAt: iso(trip.startedAt),
    endedAt: iso(trip.endedAt),
    durationMinutes: trip.durationMinutes,
    startOdometerKm: trip.startOdometerKm,
    endOdometerKm: trip.endOdometerKm,
    distanceKm: trip.distanceKm,
    projectId: trip.projectId,
    billable: trip.billable,
    invoiceId: trip.invoiceId,
    billedAt: iso(trip.billedAt),
    trackPointCount: trip.trackPointCount,
    revision: trip.revision,
    locked: trip.locked,
    voidedAt: iso(trip.voidedAt),
    missingFields: [...(trip.missingFields ?? [])],
    createdAt: iso(trip.createdAt),
    updatedAt: iso(trip.updatedAt),
  };
}

export function toVehicleFuelEntryWebhookPayload(entry: VehicleFuelEntryResponseDto): Record<string, unknown> {
  return {
    id: entry.id,
    vehicleId: entry.vehicleId,
    entryNumber: entry.entryNumber,
    kind: entry.kind,
    energyType: entry.energyType,
    fueledAt: iso(entry.fueledAt),
    quantity: entry.quantity,
    unit: entry.unit,
    odometerKm: entry.odometerKm,
    fullTank: entry.fullTank,
    amountGross: entry.amountGross,
    amountNet: entry.amountNet,
    vatAmount: entry.vatAmount,
    vatRate: entry.vatRate,
    currency: entry.currency,
    paymentMethod: entry.paymentMethod,
    driverUserId: entry.driverUserId,
    costCenterId: entry.costCenterId,
    supplierInvoiceId: entry.supplierInvoiceId,
    booksExpense: entry.booksExpense,
    voidedAt: iso(entry.voidedAt),
    createdAt: iso(entry.createdAt),
  };
}

/** Maintenance plan item (`title` and `notes` are free text). */
export function toVehicleMaintenanceItemWebhookPayload(
  item: VehicleMaintenanceItemResponseDto,
): Record<string, unknown> {
  return {
    id: item.id,
    vehicleId: item.vehicleId,
    kind: item.kind,
    intervalMonths: item.intervalMonths,
    intervalKm: item.intervalKm,
    nextDueOn: item.nextDueOn,
    nextDueKm: item.nextDueKm,
    lastDoneOn: item.lastDoneOn,
    lastDoneKm: item.lastDoneKm,
    active: item.active,
    dueState: item.dueState,
  };
}

/** Maintenance item from the reminder job (raw row columns). */
export function toVehicleMaintenanceReminderWebhookPayload(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row['id'] ?? null,
    vehicleId: row['vehicle_id'] ?? null,
    kind: row['kind'] ?? null,
    nextDueOn: row['next_due_on'] ?? null,
    nextDueKm: row['next_due_km'] ?? null,
    odometerKm: row['odometer_km'] ?? null,
  };
}

/** Performed maintenance (`vehicle.maintenance.completed`): no workshop, result, title or notes. */
export function toVehicleMaintenanceRecordWebhookPayload(
  record: VehicleMaintenanceRecordResponseDto,
): Record<string, unknown> {
  return {
    id: record.id,
    vehicleId: record.vehicleId,
    itemId: record.itemId,
    kind: record.kind,
    performedOn: record.performedOn,
    odometerKm: record.odometerKm,
    costNet: record.costNet,
    currency: record.currency,
    supplierInvoiceId: record.supplierInvoiceId,
    createdAt: iso(record.createdAt),
  };
}

/** Licence check: the driver only as user id (`driverKey` can embed the name). */
export function toVehicleLicenceCheckWebhookPayload(check: VehicleLicenceCheckResponseDto): Record<string, unknown> {
  return {
    id: check.id,
    driverUserId: check.driverUserId,
    checkedOn: check.checkedOn,
    method: check.method,
    result: check.result,
    licenceExpiresOn: check.licenceExpiresOn,
    nextCheckDue: check.nextCheckDue,
    checkedByUserId: check.checkedByUserId,
    createdAt: iso(check.createdAt),
  };
}

/** Licence check from the reminder job (raw row columns). */
export function toVehicleLicenceCheckReminderWebhookPayload(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row['id'] ?? null,
    driverUserId: row['driver_user_id'] ?? null,
    nextCheckDue: row['next_check_due'] ?? null,
  };
}

export function toVehicleAccidentWebhookPayload(accident: VehicleAccidentResponseDto): Record<string, unknown> {
  return {
    id: accident.id,
    vehicleId: accident.vehicleId,
    accidentNumber: accident.accidentNumber,
    occurredAt: iso(accident.occurredAt),
    driverUserId: accident.driverUserId,
    tripId: accident.tripId,
    status: accident.status,
    fault: accident.fault,
    injuries: accident.injuries,
    policeInvolved: accident.policeInvolved,
    vehicleDrivable: accident.vehicleDrivable,
    estimatedDamage: accident.estimatedDamage,
    repairCost: accident.repairCost,
    insuranceReimbursement: accident.insuranceReimbursement,
    deductible: accident.deductible,
    netCost: accident.netCost,
    currency: accident.currency,
    attachmentCount: accident.attachments?.length ?? 0,
    closedAt: iso(accident.closedAt),
    createdAt: iso(accident.createdAt),
    updatedAt: iso(accident.updatedAt),
  };
}

export function toVehicleAttachmentWebhookPayload(attachment: VehicleAttachmentResponseDto): Record<string, unknown> {
  return {
    id: attachment.id,
    ownerType: attachment.ownerType,
    ownerId: attachment.ownerId,
    contentType: attachment.contentType,
    byteSize: attachment.byteSize,
    isImage: attachment.isImage,
    createdAt: iso(attachment.createdAt),
  };
}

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

/** Thin shipment payload: carrier and tracking data and the contents as ids (no address, no e-mail). */
export function toShipmentWebhookPayload(shipment: ShipmentResponseDto): Record<string, unknown> {
  return {
    id: shipment.id,
    shipmentNumber: shipment.shipmentNumber,
    userId: shipment.userId,
    status: shipment.status,
    carrier: shipment.carrier,
    carrierLabel: shipment.carrierLabel,
    trackingNumber: shipment.trackingNumber,
    trackingUrl: shipment.trackingUrl,
    shippedAt: shipment.shippedAt,
    deliveredAt: shipment.deliveredAt,
    items: shipment.items.map((item) => ({
      withdrawalRequestId: item.requestId,
      articleId: item.articleId,
      articleNumber: item.articleNumber,
      quantity: item.quantity,
      articleOrderId: item.articleOrderId,
      subscriptionId: item.subscriptionId,
    })),
    createdAt: shipment.createdAt,
  };
}

/** Fields of a document the webhook payloads read (the document entity fits). */
export interface DocumentWebhookSource {
  id: string;
  number: string;
  status: string;
  language?: string | null;
  source?: string | null;
  templateId?: string | null;
  templateVersionId?: string | null;
  customerUserId?: string | null;
  sentAt?: Date | string | null;
  expiresAt?: Date | string | null;
  completedAt?: Date | string | null;
  finalStoredFileId?: string | null;
}

/** Fields of a document party the webhook payloads read (the party entity fits). */
export interface DocumentPartyWebhookSource {
  id: string;
  roleKey?: string | null;
  kind: string;
  action: string;
  status: string;
  signingOrder: number;
  userId?: string | null;
  method?: string | null;
}

/** Party counters of a document webhook. */
export interface DocumentPartyCounts {
  signers: number;
  signed: number;
  copyRecipients?: number;
}

/**
 * Documents and signatures: ids, numbers, states, counts and the short Document ID of the final file only. Never the
 * title, names, emails, field values, decline or void reasons, IPs or signature evidence.
 */
export function toDocumentWebhookPayload(
  document: DocumentWebhookSource,
  extra: { counts?: DocumentPartyCounts; documentIdShort?: string | null; channel?: string | null } = {},
): Record<string, unknown> {
  return {
    documentId: document.id,
    number: document.number,
    status: document.status,
    language: document.language ?? null,
    source: document.source ?? null,
    templateId: document.templateId ?? null,
    templateVersionId: document.templateVersionId ?? null,
    customerUserId: document.customerUserId ?? null,
    sentAt: iso(document.sentAt),
    expiresAt: iso(document.expiresAt),
    completedAt: iso(document.completedAt),
    ...(extra.counts ? { counts: { ...extra.counts } } : {}),
    ...(extra.documentIdShort ? { documentIdShort: extra.documentIdShort } : {}),
    ...(extra.channel ? { channel: extra.channel } : {}),
  };
}

/** A party event: the document payload plus the party's id, role, kind, state and account id (no name or email). */
export function toDocumentPartyWebhookPayload(
  document: DocumentWebhookSource,
  party: DocumentPartyWebhookSource,
  counts?: DocumentPartyCounts,
): Record<string, unknown> {
  return {
    ...toDocumentWebhookPayload(document, { counts }),
    partyId: party.id,
    roleKey: party.roleKey ?? null,
    kind: party.kind,
    action: party.action,
    partyStatus: party.status,
    signingOrder: party.signingOrder,
    userId: party.userId ?? null,
    method: party.method ?? null,
  };
}
