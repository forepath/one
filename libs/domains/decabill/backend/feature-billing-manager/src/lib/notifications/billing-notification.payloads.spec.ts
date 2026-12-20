import {
  toArticleWebhookPayload,
  toInventoryLendingWebhookPayload,
  toInventoryMovementWebhookPayload,
  toVehicleAccidentWebhookPayload,
  toVehicleAttachmentWebhookPayload,
  toVehicleFuelEntryWebhookPayload,
  toVehicleLicenceCheckReminderWebhookPayload,
  toVehicleLicenceCheckWebhookPayload,
  toVehicleMaintenanceItemWebhookPayload,
  toVehicleMaintenanceRecordWebhookPayload,
  toVehicleMaintenanceReminderWebhookPayload,
  toVehicleTripWebhookPayload,
  toVehicleWebhookPayload,
  toWithdrawalRequestWebhookPayload,
  toDocumentPartyWebhookPayload,
  toDocumentWebhookPayload,
} from './billing-notification.payloads';

/** Personal data and free text that must never reach a webhook payload. */
const PII_VALUES = [
  'Jane Doe',
  'jane@example.com',
  'Main Street 1',
  'B-JD 123',
  'WVWZZZ1JZXW000001',
  'B072RRE2I55',
  'private note',
  'customer visit at ACME',
  'Insurer AG',
  'CLAIM-42',
  'SN-0001',
  'jane-doe.jpg',
];

function expectNoPii(payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);

  for (const value of PII_VALUES) {
    expect(serialized).not.toContain(value);
  }
}

const at = new Date('2026-12-01T10:00:00.000Z');

describe('billing notification payload mappers', () => {
  it('maps vehicles without licence plate, VIN, make, insurer or driver name', () => {
    const payload = toVehicleWebhookPayload({
      id: 'veh-1',
      tenantId: 'tenant-a',
      vehicleNumber: 'FZ-0001',
      licensePlate: 'B-JD 123',
      vin: 'WVWZZZ1JZXW000001',
      type: 'car',
      category: 'M1',
      make: 'VW',
      model: 'Golf',
      fuelType: 'diesel',
      ownership: 'owned',
      status: 'active',
      odometerKm: 12000,
      odometerReadAt: at,
      defaultDriverUserId: 'user-1',
      defaultDriverName: 'Jane Doe',
      fixedAssetId: null,
      inventoryWarehouseId: null,
      costCenterId: 'cc-1',
      insurer: 'Insurer AG',
      insurancePolicyNumber: 'CLAIM-42',
      notes: 'private note',
      createdAt: at,
      updatedAt: at,
    } as never);

    expect(Object.keys(payload).sort()).toEqual(
      [
        'category',
        'costCenterId',
        'createdAt',
        'defaultDriverUserId',
        'fixedAssetId',
        'fuelType',
        'id',
        'inventoryWarehouseId',
        'odometerKm',
        'odometerReadAt',
        'ownership',
        'status',
        'type',
        'updatedAt',
        'vehicleNumber',
      ].sort(),
    );
    expect(payload['odometerReadAt']).toBe('2026-12-01T10:00:00.000Z');
    expectNoPii(payload);
  });

  it('maps trips without driver name, addresses, coordinates, waypoints, purpose or partner', () => {
    const payload = toVehicleTripWebhookPayload({
      id: 'trip-1',
      tenantId: 'tenant-a',
      vehicleId: 'veh-1',
      vehicleNumber: 'FZ-0001',
      licensePlate: 'B-JD 123',
      sequence: 3,
      tripType: 'business',
      status: 'complete',
      source: 'manual',
      driverUserId: 'user-1',
      driverName: 'Jane Doe',
      startedAt: at,
      endedAt: at,
      durationMinutes: 30,
      startOdometerKm: 100,
      endOdometerKm: 120,
      distanceKm: 20,
      startAddress: 'Main Street 1',
      startLat: 52.5,
      startLon: 13.4,
      endAddress: 'Main Street 1',
      endLat: 52.6,
      endLon: 13.5,
      waypoints: [{ address: 'Main Street 1', lat: 52.55, lon: 13.45 }],
      route: 'Main Street 1',
      purpose: 'customer visit at ACME',
      businessPartner: 'Jane Doe',
      notes: 'private note',
      projectId: 'proj-1',
      projectName: 'customer visit at ACME',
      billable: true,
      invoiceId: null,
      billedAt: null,
      trackPointCount: 0,
      revision: 1,
      locked: false,
      voidedAt: null,
      voidReason: 'private note',
      missingFields: ['purpose'],
      createdAt: at,
      updatedAt: at,
    } as never);

    expect(payload).toEqual(
      expect.objectContaining({ id: 'trip-1', vehicleId: 'veh-1', driverUserId: 'user-1', distanceKm: 20 }),
    );

    for (const key of ['driverName', 'startAddress', 'endAddress', 'startLat', 'waypoints', 'purpose', 'route']) {
      expect(payload).not.toHaveProperty(key);
    }

    expectNoPii(payload);
  });

  it('maps fuel entries without station, address, coordinates, driver name or notes', () => {
    const payload = toVehicleFuelEntryWebhookPayload({
      id: 'fuel-1',
      vehicleId: 'veh-1',
      licensePlate: 'B-JD 123',
      entryNumber: 'TK-1',
      amountGross: 80,
      station: 'Main Street 1',
      address: 'Main Street 1',
      lat: 52.5,
      lon: 13.4,
      driverUserId: 'user-1',
      driverName: 'Jane Doe',
      notes: 'private note',
      fueledAt: at,
      createdAt: at,
      voidedAt: null,
    } as never);

    expect(payload).toEqual(expect.objectContaining({ id: 'fuel-1', amountGross: 80, driverUserId: 'user-1' }));
    expect(payload).not.toHaveProperty('lat');
    expectNoPii(payload);
  });

  it('maps maintenance items, records and reminder rows without titles, workshops or plates', () => {
    const item = toVehicleMaintenanceItemWebhookPayload({
      id: 'm-1',
      vehicleId: 'veh-1',
      licensePlate: 'B-JD 123',
      kind: 'inspection',
      title: 'private note',
      notes: 'private note',
      dueState: 'due',
    } as never);
    const record = toVehicleMaintenanceRecordWebhookPayload({
      id: 'r-1',
      vehicleId: 'veh-1',
      licensePlate: 'B-JD 123',
      title: 'private note',
      workshop: 'Insurer AG',
      result: 'private note',
      notes: 'private note',
      createdAt: at,
    } as never);
    const reminder = toVehicleMaintenanceReminderWebhookPayload({
      id: 'm-1',
      vehicle_id: 'veh-1',
      kind: 'inspection',
      title: 'private note',
      next_due_on: '2026-12-10',
      next_due_km: null,
      license_plate: 'B-JD 123',
      odometer_km: 12000,
    });

    expect(item).toEqual(expect.objectContaining({ id: 'm-1', dueState: 'due' }));
    expect(record).toEqual(expect.objectContaining({ id: 'r-1', vehicleId: 'veh-1' }));
    expect(reminder).toEqual({
      id: 'm-1',
      vehicleId: 'veh-1',
      kind: 'inspection',
      nextDueOn: '2026-12-10',
      nextDueKm: null,
      odometerKm: 12000,
    });
    expectNoPii(item);
    expectNoPii(record);
    expectNoPii(reminder);
  });

  it('maps licence checks to the driver user id only', () => {
    const payload = toVehicleLicenceCheckWebhookPayload({
      id: 'lc-1',
      driverUserId: 'user-1',
      driverName: 'Jane Doe',
      driverKey: 'name:jane doe',
      licenceNumber: 'B072RRE2I55',
      licenceClasses: 'B',
      issuingCountry: 'DE',
      checkedOn: '2026-12-01',
      result: 'valid',
      nextCheckDue: '2027-06-01',
      notes: 'private note',
      createdAt: at,
    } as never);
    const reminder = toVehicleLicenceCheckReminderWebhookPayload({
      id: 'lc-1',
      driver_user_id: null,
      driver_name: 'Jane Doe',
      driver_key: 'name:jane doe',
      next_check_due: '2026-12-10',
    });

    expect(Object.keys(payload).sort()).toEqual(
      [
        'checkedByUserId',
        'checkedOn',
        'createdAt',
        'driverUserId',
        'id',
        'licenceExpiresOn',
        'method',
        'nextCheckDue',
        'result',
      ].sort(),
    );
    expect(reminder).toEqual({ id: 'lc-1', driverUserId: null, nextCheckDue: '2026-12-10' });
    expect(JSON.stringify([payload, reminder])).not.toContain('jane doe');
    expectNoPii(payload);
  });

  it('maps accidents and attachments without parties, addresses, insurance data, descriptions or file names', () => {
    const accident = toVehicleAccidentWebhookPayload({
      id: 'acc-1',
      vehicleId: 'veh-1',
      licensePlate: 'B-JD 123',
      accidentNumber: 'UF-1',
      occurredAt: at,
      address: 'Main Street 1',
      lat: 52.5,
      driverUserId: 'user-1',
      driverName: 'Jane Doe',
      description: 'private note',
      otherParties: [{ name: 'Jane Doe' }],
      witnesses: [{ name: 'Jane Doe' }],
      policeReportNumber: 'CLAIM-42',
      insurer: 'Insurer AG',
      insuranceClaimNumber: 'CLAIM-42',
      attachments: [{ id: 'att-1' }],
      createdAt: at,
      updatedAt: at,
    } as never);
    const attachment = toVehicleAttachmentWebhookPayload({
      id: 'att-1',
      ownerType: 'accident',
      ownerId: 'acc-1',
      fileName: 'jane-doe.jpg',
      caption: 'private note',
      contentType: 'image/jpeg',
      byteSize: 100,
      isImage: true,
      createdAt: at,
    });

    expect(accident).toEqual(expect.objectContaining({ id: 'acc-1', attachmentCount: 1, driverUserId: 'user-1' }));
    expect(attachment).toEqual({
      id: 'att-1',
      ownerType: 'accident',
      ownerId: 'acc-1',
      contentType: 'image/jpeg',
      byteSize: 100,
      isImage: true,
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    expectNoPii(accident);
  });

  it('maps inventory articles, movements, lendings and withdrawal requests without personal data', () => {
    const article = toArticleWebhookPayload({
      id: 'art-1',
      articleNumber: 'A-1',
      name: 'Laptop',
      description: 'private note',
      manufacturer: 'ACME',
      purchasePriceNet: 500,
    } as never);
    const movement = toInventoryMovementWebhookPayload({
      id: 'mov-1',
      type: 'lending',
      articleId: 'art-1',
      source: { compartmentId: 'c-1', warehouseName: 'Main' },
      target: null,
      reference: 'private note',
      note: 'private note',
      serialNumbers: ['SN-0001'],
      lending: { borrowerName: 'Jane Doe' },
      performedByEmail: 'jane@example.com',
    } as never);
    const lending = toInventoryLendingWebhookPayload({
      id: 'len-1',
      article: { id: 'art-1', name: 'Laptop' },
      borrower: {
        userId: 'user-1',
        name: 'Jane Doe',
        email: 'jane@example.com',
        customerNumber: 'C-1',
        kind: 'customer',
      },
      note: 'private note',
      outstandingSerialNumbers: ['SN-0001'],
      movementIds: ['mov-1'],
    } as never);
    const request = toWithdrawalRequestWebhookPayload({
      id: 'wr-1',
      article: { id: 'art-1' },
      userId: 'user-1',
      customerEmail: 'jane@example.com',
      sourceLabel: 'Jane Doe',
      decisionNote: 'private note',
      movementIds: [],
    } as never);

    expect(article).not.toHaveProperty('description');
    expect(article).not.toHaveProperty('purchasePriceNet');
    expect(movement).toEqual(
      expect.objectContaining({
        id: 'mov-1',
        sourceCompartmentId: 'c-1',
        targetCompartmentId: null,
        serialNumberCount: 1,
      }),
    );
    expect(lending).toEqual(
      expect.objectContaining({ id: 'len-1', articleId: 'art-1', borrowerUserId: 'user-1', borrowerKind: 'customer' }),
    );
    expect(lending).not.toHaveProperty('borrower');
    expect(request).toEqual(expect.objectContaining({ id: 'wr-1', articleId: 'art-1', userId: 'user-1' }));

    for (const payload of [article, movement, lending, request]) {
      expectNoPii(payload);
    }
  });

  it('maps documents and parties to ids, numbers, states and counts only', () => {
    const document = {
      id: 'doc-1',
      number: 'DOC-2026-00001',
      status: 'completed',
      language: 'de',
      source: 'editor',
      templateId: 'tpl-1',
      templateVersionId: 'tv-1',
      customerUserId: 'cust-1',
      sentAt: new Date('2026-12-01T00:00:00Z'),
      expiresAt: null,
      completedAt: new Date('2026-12-02T00:00:00Z'),
      title: 'NDA with Jane',
      message: 'secret',
      voidReason: 'reason',
    };
    const payload = toDocumentWebhookPayload(document, {
      counts: { signers: 2, signed: 2, copyRecipients: 1 },
      documentIdShort: 'abc1234',
    });

    expect(payload).toEqual({
      documentId: 'doc-1',
      number: 'DOC-2026-00001',
      status: 'completed',
      language: 'de',
      source: 'editor',
      templateId: 'tpl-1',
      templateVersionId: 'tv-1',
      customerUserId: 'cust-1',
      sentAt: '2026-12-01T00:00:00.000Z',
      expiresAt: null,
      completedAt: '2026-12-02T00:00:00.000Z',
      counts: { signers: 2, signed: 2, copyRecipients: 1 },
      documentIdShort: 'abc1234',
    });

    const party = toDocumentPartyWebhookPayload(document, {
      id: 'p-1',
      roleKey: 'client',
      kind: 'external',
      action: 'sign',
      status: 'signed',
      signingOrder: 1,
      method: 'paper',
      name: 'Jane Doe',
      email: 'jane@example.com',
      declineReason: 'no',
    } as never);

    expect(party).toEqual(
      expect.objectContaining({
        partyId: 'p-1',
        roleKey: 'client',
        kind: 'external',
        partyStatus: 'signed',
        userId: null,
      }),
    );
    expect(JSON.stringify(party)).not.toMatch(/Jane|example\.com|NDA|secret|reason|"no"/);
  });
});
