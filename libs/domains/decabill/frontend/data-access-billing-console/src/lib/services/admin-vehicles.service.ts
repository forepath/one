import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { SpoolJob } from '../types/spooler.types';
import type {
  Vehicle,
  VehicleAccident,
  VehicleAccidentInput,
  VehicleAccidentListParams,
  VehicleAttachment,
  VehicleAttachmentOwner,
  VehicleDriver,
  VehicleFuelEntry,
  VehicleFuelEntryInput,
  VehicleFuelEntryUpdate,
  VehicleFuelListParams,
  VehicleGeocodeResult,
  VehicleGpxImportInput,
  VehicleInput,
  VehicleLicenceCheck,
  VehicleLicenceCheckInput,
  VehicleListParams,
  VehicleMaintenanceItem,
  VehicleMaintenanceItemInput,
  VehicleMaintenanceListParams,
  VehicleLicenceCheckListParams,
  VehicleDriverListParams,
  VehicleMaintenanceRecordListParams,
  VehicleMaintenanceRecord,
  VehicleMaintenanceRecordInput,
  VehicleMapConfig,
  VehicleOdometerInput,
  VehiclePage,
  VehicleStatistics,
  VehicleStatisticsParams,
  VehicleSummary,
  VehicleTrack,
  VehicleTrip,
  VehicleTripInput,
  VehicleTripListParams,
  VehicleTripRevision,
  VehicleViewTenant,
} from '../types/vehicles.types';

import { AdminSpoolerService } from './admin-spooler.service';

type QueryValue = string | number | boolean | null | undefined;

function toParams(values: Record<string, QueryValue>): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'string' ? value.trim() : String(value);

    if (text !== '') params = params.set(key, text);
  }

  return params;
}

/** Body of a write: the viewed tenant is sent as `viewTenantId` (another tenant needs global views). */
function withTenant<T extends object>(body: T, viewTenantId: VehicleViewTenant): T & { viewTenantId?: string } {
  return viewTenantId ? { ...body, viewTenantId } : body;
}

/** Multipart body: the file plus the given text fields (empty values left out). */
function toForm(file: File, fields: Record<string, QueryValue>): FormData {
  const form = new FormData();

  form.append('file', file, file.name);

  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'string' ? value.trim() : String(value);

    if (text !== '') form.append(key, text);
  }

  return form;
}

const id = (value: string) => encodeURIComponent(value);

/**
 * Admin fleet API (`/admin/billing/vehicles`, `/admin/billing/vehicle-trips`; scopes `vehicles:admin` /
 * `vehicle_trips:admin`). Reads accept `viewTenantId` (another tenant or `all`); writes accept another tenant only.
 * Every file download (logbook PDF, accident report, photos / documents) goes through the spooler.
 */
@Injectable({
  providedIn: 'root',
})
export class AdminVehiclesService {
  private readonly http = inject(HttpClient);
  private readonly spooler = inject(AdminSpoolerService);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/vehicles`;
  }

  private get tripsUrl(): string {
    return `${this.environment.billing.urls.restApi}/admin/billing/vehicle-trips`;
  }

  // ---- Vehicles ----

  list(params: VehicleListParams = {}, viewTenantId?: VehicleViewTenant): Observable<VehiclePage<Vehicle>> {
    return this.http.get<VehiclePage<Vehicle>>(this.baseUrl, { params: toParams({ ...params, viewTenantId }) });
  }

  summary(viewTenantId?: VehicleViewTenant): Observable<VehicleSummary> {
    return this.http.get<VehicleSummary>(`${this.baseUrl}/summary`, { params: toParams({ viewTenantId }) });
  }

  statistics(params: VehicleStatisticsParams, viewTenantId?: VehicleViewTenant): Observable<VehicleStatistics> {
    return this.http.get<VehicleStatistics>(`${this.baseUrl}/statistics`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  get(vehicleId: string, viewTenantId?: VehicleViewTenant): Observable<Vehicle> {
    return this.http.get<Vehicle>(`${this.baseUrl}/${id(vehicleId)}`, { params: toParams({ viewTenantId }) });
  }

  create(dto: VehicleInput, viewTenantId?: VehicleViewTenant): Observable<Vehicle> {
    return this.http.post<Vehicle>(this.baseUrl, withTenant(dto, viewTenantId));
  }

  update(vehicleId: string, dto: VehicleInput, viewTenantId?: VehicleViewTenant): Observable<Vehicle> {
    return this.http.post<Vehicle>(`${this.baseUrl}/${id(vehicleId)}`, withTenant(dto, viewTenantId));
  }

  delete(vehicleId: string, viewTenantId?: VehicleViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id(vehicleId)}`, { params: toParams({ viewTenantId }) });
  }

  recordOdometer(vehicleId: string, dto: VehicleOdometerInput, viewTenantId?: VehicleViewTenant): Observable<Vehicle> {
    return this.http.post<Vehicle>(`${this.baseUrl}/${id(vehicleId)}/odometer`, withTenant(dto, viewTenantId));
  }

  /** Yearly logbook PDF (spooled, then downloaded from the spooler). */
  downloadLogbook(vehicleId: string, year: number, viewTenantId?: VehicleViewTenant): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.baseUrl}/${id(vehicleId)}/logbook/spool`, withTenant({ year }, viewTenantId)),
    );
  }

  // ---- Trips (logbook) ----

  listTrips(
    params: VehicleTripListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleTrip>> {
    return this.http.get<VehiclePage<VehicleTrip>>(this.tripsUrl, {
      params: toParams({ ...params, unbilledOnly: params.unbilledOnly ? 'true' : undefined, viewTenantId }),
    });
  }

  getTrip(tripId: string, viewTenantId?: VehicleViewTenant): Observable<VehicleTrip> {
    return this.http.get<VehicleTrip>(`${this.tripsUrl}/${id(tripId)}`, { params: toParams({ viewTenantId }) });
  }

  createTrip(dto: VehicleTripInput, viewTenantId?: VehicleViewTenant): Observable<VehicleTrip> {
    return this.http.post<VehicleTrip>(this.tripsUrl, withTenant(dto, viewTenantId));
  }

  updateTrip(tripId: string, dto: VehicleTripInput, viewTenantId?: VehicleViewTenant): Observable<VehicleTrip> {
    return this.http.post<VehicleTrip>(`${this.tripsUrl}/${id(tripId)}`, withTenant(dto, viewTenantId));
  }

  voidTrip(tripId: string, reason: string, viewTenantId?: VehicleViewTenant): Observable<VehicleTrip> {
    return this.http.post<VehicleTrip>(`${this.tripsUrl}/${id(tripId)}/void`, withTenant({ reason }, viewTenantId));
  }

  tripRevisions(tripId: string, viewTenantId?: VehicleViewTenant): Observable<VehicleTripRevision[]> {
    return this.http.get<VehicleTripRevision[]>(`${this.tripsUrl}/${id(tripId)}/revisions`, {
      params: toParams({ viewTenantId }),
    });
  }

  tripTrack(tripId: string, viewTenantId?: VehicleViewTenant): Observable<VehicleTrack> {
    return this.http.get<VehicleTrack>(`${this.tripsUrl}/${id(tripId)}/track`, { params: toParams({ viewTenantId }) });
  }

  /** Attaches a GPX track to an existing trip. */
  attachTrack(tripId: string, file: File, viewTenantId?: VehicleViewTenant): Observable<VehicleTrip> {
    return this.http.post<VehicleTrip>(`${this.tripsUrl}/${id(tripId)}/track`, toForm(file, { viewTenantId }));
  }

  /** Creates a trip from a GPX file (stays `incomplete` until classified). */
  importGpx(file: File, dto: VehicleGpxImportInput, viewTenantId?: VehicleViewTenant): Observable<VehicleTrip> {
    return this.http.post<VehicleTrip>(`${this.tripsUrl}/import-gpx`, toForm(file, { ...dto, viewTenantId }));
  }

  // ---- Fuel / charging ----

  listFuel(
    params: VehicleFuelListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleFuelEntry>> {
    return this.http.get<VehiclePage<VehicleFuelEntry>>(`${this.baseUrl}/fuel-entries`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  getFuel(entryId: string, viewTenantId?: VehicleViewTenant): Observable<VehicleFuelEntry> {
    return this.http.get<VehicleFuelEntry>(`${this.baseUrl}/fuel-entries/${id(entryId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  createFuel(dto: VehicleFuelEntryInput, viewTenantId?: VehicleViewTenant): Observable<VehicleFuelEntry> {
    return this.http.post<VehicleFuelEntry>(`${this.baseUrl}/fuel-entries`, withTenant(dto, viewTenantId));
  }

  updateFuel(
    entryId: string,
    dto: VehicleFuelEntryUpdate,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleFuelEntry> {
    return this.http.post<VehicleFuelEntry>(
      `${this.baseUrl}/fuel-entries/${id(entryId)}`,
      withTenant(dto, viewTenantId),
    );
  }

  voidFuel(entryId: string, reason: string, viewTenantId?: VehicleViewTenant): Observable<VehicleFuelEntry> {
    return this.http.post<VehicleFuelEntry>(
      `${this.baseUrl}/fuel-entries/${id(entryId)}/void`,
      withTenant({ reason }, viewTenantId),
    );
  }

  // ---- Maintenance ----

  listMaintenanceItems(
    params: VehicleMaintenanceListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleMaintenanceItem>> {
    return this.http.get<VehiclePage<VehicleMaintenanceItem>>(`${this.baseUrl}/maintenance/items`, {
      params: toParams({ ...params, dueOnly: params.dueOnly ? 'true' : undefined, viewTenantId }),
    });
  }

  createMaintenanceItem(
    dto: VehicleMaintenanceItemInput,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleMaintenanceItem> {
    return this.http.post<VehicleMaintenanceItem>(`${this.baseUrl}/maintenance/items`, withTenant(dto, viewTenantId));
  }

  updateMaintenanceItem(
    itemId: string,
    dto: VehicleMaintenanceItemInput,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleMaintenanceItem> {
    return this.http.post<VehicleMaintenanceItem>(
      `${this.baseUrl}/maintenance/items/${id(itemId)}`,
      withTenant(dto, viewTenantId),
    );
  }

  deleteMaintenanceItem(itemId: string, viewTenantId?: VehicleViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/maintenance/items/${id(itemId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  /** "Mark done": records the maintenance and moves the item's next due date / km. */
  completeMaintenanceItem(
    itemId: string,
    dto: VehicleMaintenanceRecordInput,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleMaintenanceRecord> {
    return this.http.post<VehicleMaintenanceRecord>(
      `${this.baseUrl}/maintenance/items/${id(itemId)}/complete`,
      withTenant(dto, viewTenantId),
    );
  }

  listMaintenanceRecords(
    params: VehicleMaintenanceRecordListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleMaintenanceRecord>> {
    return this.http.get<VehiclePage<VehicleMaintenanceRecord>>(`${this.baseUrl}/maintenance/records`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  createMaintenanceRecord(
    dto: VehicleMaintenanceRecordInput,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleMaintenanceRecord> {
    return this.http.post<VehicleMaintenanceRecord>(
      `${this.baseUrl}/maintenance/records`,
      withTenant(dto, viewTenantId),
    );
  }

  deleteMaintenanceRecord(recordId: string, viewTenantId?: VehicleViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/maintenance/records/${id(recordId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  // ---- Drivers / licence checks ----

  listDrivers(
    params: VehicleDriverListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleDriver>> {
    return this.http.get<VehiclePage<VehicleDriver>>(`${this.baseUrl}/drivers`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  listLicenceChecks(
    params: VehicleLicenceCheckListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleLicenceCheck>> {
    return this.http.get<VehiclePage<VehicleLicenceCheck>>(`${this.baseUrl}/licence-checks`, {
      params: toParams({ ...params, viewTenantId }),
    });
  }

  createLicenceCheck(dto: VehicleLicenceCheckInput, viewTenantId?: VehicleViewTenant): Observable<VehicleLicenceCheck> {
    return this.http.post<VehicleLicenceCheck>(`${this.baseUrl}/licence-checks`, withTenant(dto, viewTenantId));
  }

  deleteLicenceCheck(checkId: string, viewTenantId?: VehicleViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/licence-checks/${id(checkId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  // ---- Accidents ----

  listAccidents(
    params: VehicleAccidentListParams = {},
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehiclePage<VehicleAccident>> {
    return this.http.get<VehiclePage<VehicleAccident>>(`${this.baseUrl}/accidents`, {
      params: toParams({ ...params, openOnly: params.openOnly ? 'true' : undefined, viewTenantId }),
    });
  }

  getAccident(accidentId: string, viewTenantId?: VehicleViewTenant): Observable<VehicleAccident> {
    return this.http.get<VehicleAccident>(`${this.baseUrl}/accidents/${id(accidentId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  createAccident(dto: VehicleAccidentInput, viewTenantId?: VehicleViewTenant): Observable<VehicleAccident> {
    return this.http.post<VehicleAccident>(`${this.baseUrl}/accidents`, withTenant(dto, viewTenantId));
  }

  updateAccident(
    accidentId: string,
    dto: VehicleAccidentInput,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleAccident> {
    return this.http.post<VehicleAccident>(
      `${this.baseUrl}/accidents/${id(accidentId)}`,
      withTenant(dto, viewTenantId),
    );
  }

  deleteAccident(accidentId: string, viewTenantId?: VehicleViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/accidents/${id(accidentId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  /** Accident report PDF (spooled, then downloaded from the spooler). */
  downloadAccidentReport(accidentId: string, viewTenantId?: VehicleViewTenant): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(
        `${this.baseUrl}/accidents/${id(accidentId)}/report/spool`,
        withTenant({}, viewTenantId),
      ),
    );
  }

  // ---- Attachments (photos / documents) ----

  listAttachments(
    ownerType: VehicleAttachmentOwner,
    ownerId: string,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleAttachment[]> {
    return this.http.get<VehicleAttachment[]>(`${this.baseUrl}/attachments/${ownerType}/${id(ownerId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  uploadAttachment(
    ownerType: VehicleAttachmentOwner,
    ownerId: string,
    file: File,
    caption?: string | null,
    viewTenantId?: VehicleViewTenant,
  ): Observable<VehicleAttachment> {
    return this.http.post<VehicleAttachment>(
      `${this.baseUrl}/attachments/${ownerType}/${id(ownerId)}`,
      toForm(file, { caption }),
      { params: toParams({ viewTenantId }) },
    );
  }

  /** In-app photo preview (JPEG, PNG, WebP); not a download, so it does not create a spool job. */
  previewAttachment(attachmentId: string, viewTenantId?: VehicleViewTenant): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/attachments/${id(attachmentId)}/preview`, {
      params: toParams({ viewTenantId }),
      responseType: 'blob',
    });
  }

  /** A stored photo / document (spooled, then downloaded from the spooler). */
  downloadAttachment(attachmentId: string, viewTenantId?: VehicleViewTenant): Observable<Blob> {
    return this.spooler.spoolAndDownload(
      this.http.post<SpoolJob>(`${this.baseUrl}/attachments/${id(attachmentId)}/spool`, withTenant({}, viewTenantId)),
    );
  }

  deleteAttachment(attachmentId: string, viewTenantId?: VehicleViewTenant): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/attachments/${id(attachmentId)}`, {
      params: toParams({ viewTenantId }),
    });
  }

  // ---- Map / geocoding ----

  mapConfig(): Observable<VehicleMapConfig> {
    return this.http.get<VehicleMapConfig>(`${this.baseUrl}/geo/config`);
  }

  /** Address search (explicit user action only, never per keystroke: Nominatim usage policy). */
  geocode(q: string, lang?: string): Observable<VehicleGeocodeResult[]> {
    return this.http.get<VehicleGeocodeResult[]>(`${this.baseUrl}/geo/search`, { params: toParams({ q, lang }) });
  }

  reverseGeocode(lat: number, lon: number, lang?: string): Observable<VehicleGeocodeResult | null> {
    return this.http.get<VehicleGeocodeResult | null>(`${this.baseUrl}/geo/reverse`, {
      params: toParams({ lat, lon, lang }),
    });
  }
}
