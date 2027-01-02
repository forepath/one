import type {
  VehicleResponseDto,
  VehicleTripResponseDto,
  VehicleFuelEntryResponseDto,
  VehicleMaintenanceItemResponseDto,
  VehicleMaintenanceRecordResponseDto,
  VehicleLicenceCheckResponseDto,
  VehicleAccidentResponseDto,
  VehicleAttachmentResponseDto,
} from '../../vehicles/dto/vehicle.dto';
import { toIsoString } from '../utils/event-values.utils';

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
    odometerReadAt: toIsoString(vehicle.odometerReadAt),
    defaultDriverUserId: vehicle.defaultDriverUserId,
    fixedAssetId: vehicle.fixedAssetId,
    inventoryWarehouseId: vehicle.inventoryWarehouseId,
    costCenterId: vehicle.costCenterId,
    createdAt: toIsoString(vehicle.createdAt),
    updatedAt: toIsoString(vehicle.updatedAt),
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
    startedAt: toIsoString(trip.startedAt),
    endedAt: toIsoString(trip.endedAt),
    durationMinutes: trip.durationMinutes,
    startOdometerKm: trip.startOdometerKm,
    endOdometerKm: trip.endOdometerKm,
    distanceKm: trip.distanceKm,
    projectId: trip.projectId,
    billable: trip.billable,
    invoiceId: trip.invoiceId,
    billedAt: toIsoString(trip.billedAt),
    trackPointCount: trip.trackPointCount,
    revision: trip.revision,
    locked: trip.locked,
    voidedAt: toIsoString(trip.voidedAt),
    missingFields: [...(trip.missingFields ?? [])],
    createdAt: toIsoString(trip.createdAt),
    updatedAt: toIsoString(trip.updatedAt),
  };
}

export function toVehicleFuelEntryWebhookPayload(entry: VehicleFuelEntryResponseDto): Record<string, unknown> {
  return {
    id: entry.id,
    vehicleId: entry.vehicleId,
    entryNumber: entry.entryNumber,
    kind: entry.kind,
    energyType: entry.energyType,
    fueledAt: toIsoString(entry.fueledAt),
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
    voidedAt: toIsoString(entry.voidedAt),
    createdAt: toIsoString(entry.createdAt),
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
    createdAt: toIsoString(record.createdAt),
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
    createdAt: toIsoString(check.createdAt),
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
    occurredAt: toIsoString(accident.occurredAt),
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
    closedAt: toIsoString(accident.closedAt),
    createdAt: toIsoString(accident.createdAt),
    updatedAt: toIsoString(accident.updatedAt),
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
    createdAt: toIsoString(attachment.createdAt),
  };
}
