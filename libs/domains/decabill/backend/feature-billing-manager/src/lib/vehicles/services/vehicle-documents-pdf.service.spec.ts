import { VehicleTripStatus, VehicleTripType } from '../constants/vehicle.constants';
import { VehicleAccidentEntity } from '../entities/vehicle-accident.entity';
import { VehicleAttachmentEntity } from '../entities/vehicle-attachment.entity';
import { VehicleTripEntity } from '../entities/vehicle-trip.entity';
import { VehicleEntity } from '../entities/vehicle.entity';

import { VehicleDocumentsPdfService } from './vehicle-documents-pdf.service';

describe('VehicleDocumentsPdfService', () => {
  const vehicle = {
    id: 'v1',
    tenantId: 'acme',
    licensePlate: 'B-AB 123',
    vehicleNumber: 'VEH-1',
    vin: null,
    make: 'VW',
    model: 'ID.4',
    variant: null,
  };
  const trip = (overrides: Record<string, unknown>) => ({
    sequence: 1,
    revision: 1,
    status: VehicleTripStatus.COMPLETE,
    voidReason: null,
    startedAt: new Date('2026-03-10T08:00:00Z'),
    endedAt: new Date('2026-03-10T09:30:00Z'),
    startOdometerKm: 12000,
    endOdometerKm: 12150,
    tripType: VehicleTripType.BUSINESS,
    startAddress: 'Berlin',
    endAddress: 'Potsdam',
    waypoints: [],
    route: null,
    purpose: 'Customer visit',
    businessPartner: 'ACME',
    driverName: 'Max Muster',
    driverUserId: null,
    ...overrides,
  });
  const trips = [
    trip({}),
    trip({
      sequence: 2,
      tripType: VehicleTripType.PRIVATE,
      startedAt: new Date('2026-03-11T08:00:00Z'),
      endedAt: new Date('2026-03-12T09:00:00Z'),
      startOdometerKm: 12150,
      endOdometerKm: 13400,
    }),
    trip({ sequence: 3, tripType: VehicleTripType.COMMUTE, startOdometerKm: 13400, endOdometerKm: 13420 }),
  ];
  const accident = {
    id: 'acc1',
    tenantId: 'acme',
    vehicleId: 'v1',
    accidentNumber: 'ACC-2026-00001',
    occurredAt: new Date('2026-03-10T08:00:00Z'),
    status: 'claim_filed',
    fault: 'other',
    driverName: 'Max Muster',
    driverUserId: null,
    address: 'Hauptstraße 1, Berlin',
    lat: null,
    lon: null,
    odometerKm: 12345,
    vehicleDrivable: true,
    description: 'Rear-end collision',
    circumstances: null,
    conditions: null,
    injuries: false,
    injuriesDescription: null,
    policeInvolved: false,
    damageDescription: null,
    insurer: null,
    insuranceClaimNumber: null,
    estimatedDamage: '1234.5',
    repairCost: null,
    insuranceReimbursement: null,
    deductible: null,
    currency: 'EUR',
    otherParties: [],
    witnesses: [],
  };
  const queryBuilder = {
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getMany: jest.fn(async () => trips),
  };
  const repositories = new Map<unknown, unknown>([
    [VehicleEntity, { findOne: jest.fn(async () => vehicle) }],
    [VehicleTripEntity, { createQueryBuilder: jest.fn(() => queryBuilder) }],
    [VehicleAccidentEntity, { findOne: jest.fn(async () => accident) }],
    [VehicleAttachmentEntity, { find: jest.fn(async () => []) }],
  ]);
  const dataSource = { getRepository: jest.fn((entity: unknown) => repositories.get(entity)), query: jest.fn() };
  const htmlRenderer = {
    renderHtmlToPdf: jest.fn<Promise<Uint8Array>, [string]>(async () => new Uint8Array([37, 80, 68, 70])),
  };
  const outputLanguage = { defaultLanguage: jest.fn(() => 'en') };
  const service = new VehicleDocumentsPdfService(
    dataSource as never,
    htmlRenderer as never,
    { getConfig: () => ({ name: 'ACME GmbH' }) } as never,
    {} as never,
    outputLanguage as never,
  );
  const renderedHtml = () => htmlRenderer.renderHtmlToPdf.mock.calls.at(-1)?.[0] ?? '';
  const scope = { tenantFilter: null } as never;

  beforeAll(() => {
    process.env.BILLING_ACCOUNTING_TIMEZONE = 'Europe/Berlin';
  });

  afterAll(() => {
    delete process.env.BILLING_ACCOUNTING_TIMEZONE;
  });

  beforeEach(() => {
    outputLanguage.defaultLanguage.mockReturnValue('en');
  });

  it('renders the logbook in English by default', async () => {
    const result = await service.logbookPdf(scope, 'v1', 2026);
    const html = renderedHtml();

    expect(result.fileName).toBe('logbook-B-AB-123-2026.pdf');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Vehicle logbook');
    expect(html).toContain('10 Mar 2026 09:00–10:30');
    expect(html).toContain('12,000 km');
    expect(html).toContain('Home – first place of work');
    expect(html).toContain('Private share');
  });

  it('renders a German logbook (labels, trip types, dates, km and percentages)', async () => {
    outputLanguage.defaultLanguage.mockReturnValue('de');

    await service.logbookPdf(scope, 'v1', 2026);

    const html = renderedHtml();

    expect(html).toContain('<html lang="de">');
    expect(html).toContain('Fahrtenbuch');
    expect(html).toContain('Kilometerstand');
    expect(html).toContain('10.03.2026 09:00–10:30');
    expect(html).toContain('11.03.2026, 09:00 – 12.03.2026, 10:00');
    expect(html).toContain('12.000 km – 12.150 km');
    expect(html).toContain('Dienstlich');
    expect(html).toContain('Arbeitsweg');
    expect(html).toContain('Wohnung – erste Tätigkeitsstätte');
    expect(html).toContain('Privatanteil');
    expect(html).toContain('88,0 %');
    expect(html).toContain('Erstellt am');
    expect(html).not.toContain('Vehicle logbook');
  });

  it('renders a German accident report (status, fault, yes/no, amounts)', async () => {
    outputLanguage.defaultLanguage.mockReturnValue('de');

    const result = await service.accidentReportPdf(scope, 'acc1');
    const html = renderedHtml();

    expect(result.fileName).toBe('accident-ACC-2026-00001.pdf');
    expect(html).toContain('Unfallbericht');
    expect(html).toContain('Schaden bei Versicherung gemeldet');
    expect(html).toContain('Fremdverschulden');
    expect(html).toContain('Fahrzeug fahrbereit');
    expect(html).toContain('Ja');
    expect(html).toContain('Keine');
    expect(html).toContain('Nicht hinzugezogen');
    expect(html).toContain('1.234,50 EUR');
    expect(html).toContain('12.345 km');
    expect(html).toContain('10.03.2026, 09:00 (Europe/Berlin)');
    expect(html).toContain('Datum, Unterschrift Fahrer');
  });

  it('renders the accident report in English with readable status and fault', async () => {
    await service.accidentReportPdf(scope, 'acc1');

    const html = renderedHtml();

    expect(html).toContain('Accident report');
    expect(html).toContain('Claim filed');
    expect(html).toContain('Other party');
    expect(html).toContain('Not involved');
    expect(html).toContain('1,234.50 EUR');
  });
});
