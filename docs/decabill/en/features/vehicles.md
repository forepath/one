<!-- nav: Vehicles -->

# Vehicles and logbook

Fleet management for admins and managers. It covers:

- vehicle master data;
- a tax-compliant logbook (_Fahrtenbuch_) with maps;
- billable project travel;
- fuel and charging entries that book into controlling and the accounting journal;
- maintenance and inspection due dates;
- driver licence checks;
- accident management with photos.

The feature works with any configuration: without [Accounting](./accounting.md), without [Cost accounting](./cost-accounting.md) cost centers, and without a geocoding service. It respects `TENANTS_ALLOW_GLOBAL_VIEWS` (see [Tenants](#tenants)).

## Data model

| Concept         | Table                                                                      | Notes                                                                                                                                           |
| --------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Vehicle         | `billing_vehicles`                                                         | Per tenant. `VEH-{nnnnnn}` number, licence plate, VIN (unique per tenant), type, EU category, fuel type, ownership, odometer, links (see below) |
| Trip (logbook)  | `billing_vehicle_trips`                                                    | Numbered per vehicle (`sequence`). Times, odometer at start and end, locations, purpose, business partner, project, billing state               |
| Trip revision   | `billing_vehicle_trip_revisions`                                           | Append-only history: the state before every change, who changed what and why (database trigger rejects updates)                                 |
| Position        | `billing_vehicle_positions`                                                | Recorded track points (GPX import, telematics). Never kept for private trips                                                                    |
| Fuel / charging | `billing_vehicle_fuel_entries`                                             | `FUE-{year}-{nnnnn}`. Quantity, unit, odometer, full tank, gross / VAT / net amount, currency, payment method                                   |
| Maintenance     | `billing_vehicle_maintenance_items`, `billing_vehicle_maintenance_records` | Due dates by date and / or odometer with intervals and lead times; performed work with workshop, result and cost                                |
| Licence check   | `billing_vehicle_licence_checks`                                           | Driver (user account or name), licence classes, expiry, result, next check                                                                      |
| Accident        | `billing_vehicle_accidents`                                                | `ACC-{year}-{nnnnn}`. Location, driver, trip, parties, witnesses, police, injuries, damage, insurance claim, costs, status                      |
| Attachment      | `billing_vehicle_attachments`                                              | Photos and documents of vehicles, accidents, fuel entries and maintenance records (signed file registry, File Explorer `vehicles/documents`)    |
| Geocoding cache | `billing_geocode_cache`                                                    | Cached geocoding answers (30 days)                                                                                                              |

Numbers follow `TENANTS_SHARED_NUMBERS` (see [Numbering](./numbering.md)).

### Vehicle fields

| Field                                                         | Notes                                                                                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `licensePlate`                                                | Stored upper case with single spaces (`M-AB 1234`); letters incl. diacritics, digits, space, dash, dot; telematics match it without separators |
| `vin`                                                         | ISO 3779: 17 characters, digits and letters without I, O, Q. `vinCheckDigitValid` reports the North American check digit (informational)       |
| `type`                                                        | `car`, `van`, `lorry`, `tractor_unit`, `bus`, `motorcycle`, `trailer`, `agricultural`, `special`, `other`                                      |
| `category`                                                    | EU vehicle category (`M1` … `N3`, `O1` … `O4`, `L1e` … `L7e`, `T`, `C`, `R`, `S`)                                                              |
| `fuelType`                                                    | `petrol`, `diesel`, `electric`, `hybrid_petrol`, `hybrid_diesel`, `plug_in_hybrid`, `lpg`, `cng`, `lng`, `hydrogen`, `none`, `other`           |
| `ownership`                                                   | `owned`, `leased`, `financed`, `rented`, `private` (employee / owner vehicle used for business)                                                |
| `status`                                                      | `active`, `workshop`, `inactive`, `disposed`                                                                                                   |
| `initialOdometerKm`, `odometerKm`                             | Start reading (locked once the logbook has entries) and the highest known reading (trips, fuel, maintenance, accidents, telematics)            |
| `listPriceGross`                                              | Gross list price at first registration (basis of the German 1 % method)                                                                        |
| `defaultDriverUserId` / `defaultDriverName`                   | Pre-filled on new trips                                                                                                                        |
| `fixedAssetId`                                                | Register entry in the accounting [fixed assets](./accounting.md#fixed-assets)                                                                  |
| `inventoryWarehouseId`                                        | [Inventory](./inventory.md) warehouse holding the vehicle stock (service van)                                                                  |
| `costCenterId`                                                | Default cost center of the vehicle (cost accounting assignment target `vehicle`)                                                               |
| `expenseAccountNumber`                                        | Expense account of its fuel entries (accounting); see [Bookkeeping](#bookkeeping-and-controlling)                                              |
| Tank / battery capacity, seats, weights, CO₂, insurer, policy |                                                                                                                                                |

Vehicles with logbook entries, fuel entries, accidents or supplier invoice lines cannot be deleted (`409`). Set them to `disposed` or `inactive` instead.

## Logbook

The logbook meets the requirements of the German tax administration for electronic logbooks (BMF, GoBD): entries are made at the time, are complete and in order, and cannot be changed unnoticed.

| Trip type  | Mandatory fields                                                                                        | Stored                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `business` | Date and time, odometer at start and end, destination (`endAddress`), purpose, business partner, driver | Everything incl. route, waypoints, project and recorded track    |
| `private`  | Date and time, odometer at start and end, driver                                                        | Distance only: locations, purpose, project and track are removed |
| `commute`  | Date and time, odometer at start and end, driver                                                        | As business trips; no purpose or partner required                |

- **Numbering:** each vehicle numbers its trips without gaps (`sequence`). Entries are never deleted: `POST vehicle-trips/{id}/void` cancels an entry with a reason. It stays in the logbook, struck through. Billed trips cannot be voided.
- **Edit window:** an entry can be edited until `editableUntil`. That is `BILLING_VEHICLE_TRIP_EDIT_DAYS` (default 7) after it was recorded. After that, a change is a documented correction and needs a `reason`. Every change, inside the window or after it, keeps the previous state as an append-only revision (`GET vehicle-trips/{id}/revisions`).
- **Odometer continuity:** times and odometer ranges of a vehicle's trips must not overlap (`409`, naming the conflicting entry). Gaps are allowed and shown as `odometerGapKm` against the previous trip (`0` means seamless).
- **Completeness:** trips without all mandatory fields are `incomplete`, for example imported ones; `missingFields` lists what is missing. They appear as to-dos in the [Action Center](./action-center.md).
- **Billed trips:** times, odometer readings, trip type and project are frozen once a trip is billed.
- **Logbook PDF:** one document per vehicle and calendar year, in the local time of `BILLING_ACCOUNTING_TIMEZONE`. It lists all entries (voided ones with their reason, corrected ones marked `*`) and totals per trip type with the private share.

### Locations, maps and tracks

- **Maps:** OpenStreetMap through Leaflet. Tiles come from `BILLING_MAP_TILE_URL` (default `https://tile.openstreetmap.org/{z}/{x}/{y}.png`) with `BILLING_MAP_ATTRIBUTION`. The console's `CSP_IMG_SRC_EXTRA` must allow the tile host (the compose default does for OpenStreetMap).
- **Routes:** drawn from the recorded track when there is one, else as a dashed line start, waypoints, destination.
- **Geocoding:** address search and reverse lookup go through a Nominatim server, proxied by the backend (`GET vehicles/geo/search`, `…/reverse`). The proxy follows the [usage policy](https://operations.osmfoundation.org/policies/nominatim/):
  - one request per second per instance;
  - an identifying `BILLING_GEOCODING_USER_AGENT`, optionally `BILLING_GEOCODING_EMAIL`;
  - answers cached for 30 days;
  - searches only on explicit request, no autocomplete.

  `BILLING_GEOCODING_URL` points to a self-hosted instance. With `BILLING_GEOCODING_ENABLED=false`, locations are picked on the map.

- **GPX import:** `POST vehicle-trips/import-gpx` creates a trip from a GPX 1.0 / 1.1 track (multipart `file`, at most 10 MB and 50,000 points, parsed without DTD or entities). Times and coordinates come from the track. The end odometer reading defaults to start plus the track length. `POST vehicle-trips/{id}/track` attaches a track to an existing trip.
- **Telematics:** `POST vehicle-telematics/positions` takes up to 5,000 positions per call (time, latitude, longitude, optional speed, heading and odometer). The vehicle is identified by id, VIN or licence plate. Duplicates by timestamp are ignored. Positions inside a trip belong to it; positions inside a private trip are dropped. Reported odometer readings raise the vehicle's reading. A token with only `vehicle_telematics:admin` is enough (tokens that used `vehicle_trips:admin` for telematics must be re-issued).
- **Privacy:** private trips never store locations or tracks. Saving a trip as private deletes the positions of its period. Positions that belong to no trip are deleted after `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (default 30; `0` keeps them) by the daily job.

## Project travel

Projects get two optional prices: `travelPricePerKmNet` and `travelPricePerHourNet`. A project may set both, one or neither. Like the hourly rate, they are locked once travel of the project was billed.

Business trips assigned to a project (`projectId`, `billable`) are its travel. Admins record them in the logbook or directly in the project's **Travel** tab: the same trip form with the project preselected (logbook rules apply); a trip there opens for editing. Driving time is not work time: it creates no time entries and is charged only through the price per hour driven.

**Bill effort** (formerly _bill time_) bills time and travel together:

| Method | Path                                                         | Notes                                                                     |
| ------ | ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| GET    | `/admin/billing/projects/{projectId}/unbilled-effort-bounds` | Range covering unbilled time entries and billable trips (`tripCount`)     |
| POST   | `/admin/billing/projects/{projectId}/bill-effort`            | Body as before plus `includeTime` / `includeTravel` (both default `true`) |

`unbilled-time-bounds` and `bill-time` remain as aliases for API clients. They also bill travel unless `includeTravel: false` is sent; projects without travel prices behave exactly as before.

- Trips fully inside the range are billed as separate invoice lines: _Travel distance_ (km × price per km) and _Travel time_ (hours driven × price per hour). Each line appears only when its price is set and its quantity is positive.
- Travel is charged **on top of** capped and fixed prices (expenses as incurred). It never consumes the maximum or fixed price, and `billedAmountNet` of the project keeps counting time only.
- A run with travel only (no time entries) is allowed.
- Travel is billed in the project's billing currency: the explicit travel price in that currency, else the base price at the frozen exchange rate (see [Projects: billing currency](./projects.md#billing-currency)).
- Each trip stores the applied prices and its amount (`billed_km_rate_net`, `billed_hour_rate_net`, `billed_amount_net`, in the billing currency) and the invoice.
- The attached report becomes the **effort report**, with a travel section: date, vehicle, route, purpose, distance and time driven.
- The project summary reports `totalTravelKm`, `unbilledTravelKm`, `unbilledTravelMinutes`, `unbilledTripCount`, `openTravelAmountNet` and `billedTravelAmountNet`. `openBillableAmountNet` includes open travel.
- Webhook `project.effort_billed` (invoice, time and travel amounts, billing currency and applied rates).
- The driver's driving time is valued at the driver's internal hourly cost rate (frozen per trip; a driver change resets it) for the project and fleet statistics.

Customers see the business trips of their projects read-only (`GET /projects/{projectId}/trips`, scope `vehicle_trips:read`): date, times, distance, start, destination, purpose and licence plate. They never see the driver or a track. Projects with unbilled trips cannot be deleted.

## Fuel and charging

A fuel or charging entry records quantity and unit:

| Energy                 | Unit    |
| ---------------------- | ------- |
| petrol, diesel, AdBlue | litres  |
| electricity            | kWh     |
| CNG, LNG, hydrogen     | kg      |
| LPG                    | l or kg |

It also records the odometer reading, whether the tank was filled, the gross amount and VAT rate (net and VAT are derived), currency, station and location, driver and payment method. **Consumption** (`consumptionPer100Km`) is computed between full refuels of the same unit.

Entries are expense documents. They are immutable: void with a reason and record them again. Only the notes and, for fuel card entries, the covering supplier invoice can still change.

| Payment method     | Books                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `cash`             | Vehicle costs + input VAT ↔ cash                                                                      |
| `bank`             | Vehicle costs + input VAT ↔ bank                                                                      |
| `owner`            | Vehicle costs + input VAT ↔ owner contributions (paid privately)                                      |
| `supplier_invoice` | Nothing: the supplier invoice (fuel card statement) books the cost; the entry is operational data only |

## Bookkeeping and controlling

| Hook               | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost center ledger | Fuel entries that book themselves are expenses of source `vehicle_fuel`. The cost center is the explicit one of the entry, else the vehicle's default (origin `vehicle`), else the tenant default. Voids reverse at the same rate. Works without accounting; rebuilds include them.                                                                                                                                                                                                                              |
| Supplier invoices  | Lines take an optional `vehicleId`. In the [defaults chain](./cost-accounting.md#defaults-chain), the vehicle's cost center comes right after an explicit line cost center. Fleet statistics count these lines as vehicle costs.                                                                                                                                                                                                                                                                                 |
| Accounting journal | With `BILLING_ACCOUNTING_ENABLED`, fuel entries post in the same transaction, with posting issues retried by the catch-up: vehicle costs (net, KOST1 = cost center) + input VAT ↔ cash / bank / owner contributions; voids are reversal entries. The expense account is the vehicle's `expenseAccountNumber`, else the tenant setting `BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT`, else the chart role `vehicle_costs` (DE SKR03 4530 / SKR04 6530 _Laufende Kfz-Betriebskosten_), else the default expense account. |
| Journal links      | Link types `vehicle`, `vehicle_fuel_entry` and `vehicle_accident`, found by vehicle, fuel entry or accident number.                                                                                                                                                                                                                                                                                                                                                                                              |
| Fixed assets       | A vehicle links to its asset register entry; depreciation stays in accounting.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Inventory          | A vehicle links to the warehouse holding its stock.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Project billing    | Travel lines of project invoices are income of the project's cost center (existing project step of the defaults chain).                                                                                                                                                                                                                                                                                                                                                                                          |

## Maintenance and inspections

Maintenance items carry a kind and an interval in months and / or kilometres. Kinds:

- `general_inspection` (periodic technical inspection, _HU_);
- `emissions_test`;
- `safety_inspection` (_SP_ for lorries, buses and trailers);
- `service`, `oil_change`, `tyres`, `brakes`;
- `tachograph`;
- `accident_prevention` (annual _UVV_ inspection);
- `first_aid_kit`, `other`.

Each item has a next due date and / or odometer reading with lead days / km. An item is **due** within its lead time and **overdue** after it. Recording performed work (`POST vehicles/maintenance/items/{id}/complete`) stores a record (workshop, result, cost, supplier invoice, files) and moves the next due date and reading on by the interval.

## Driver licence checks

The fleet holder must check the driving licences of drivers periodically. A check records:

- the driver (user account or name), licence number, classes, issuing country and expiry;
- method (visual / electronic) and result.

The next check is due after `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS` (default 6), or at licence expiry if that comes first. `GET vehicles/drivers` lists every driver with a check, an assigned vehicle or a trip in the last 12 months, with the check state `ok`, `due` (14 days ahead), `overdue`, `invalid` or `never_checked` (filter `checkState`, `attention` = all but `ok`); drivers needing attention come first.

## Accidents

An accident record holds the following, modelled on the European Accident Statement:

- date and time, location (map), vehicle, driver and trip, odometer;
- description, circumstances and conditions, injuries, whether the vehicle is drivable;
- police (station, report number);
- other parties (name, contact, plate, vehicle, insurer, policy and green card number, damage) and witnesses;
- damage description, estimated damage, repair cost, insurance reimbursement and deductible (`netCost` = repair cost minus reimbursement);
- insurer and claim number.

Status: `reported` → `claim_filed` → `in_repair` → `settled` → `closed`.

Photos (JPEG, PNG, WebP, HEIC) and PDFs are attached per accident, at most 100 files of `BILLING_VEHICLE_ATTACHMENT_MAX_BYTES` (default 20 MB) each. The type is detected from the content, not the client's MIME type; file names are sanitized; downloads are always attachments with `nosniff`. Accidents with files cannot be deleted; close them instead. The **accident report PDF** contains all fields, the embedded photos (up to 12) and signature lines.

## Documents, downloads and the File Explorer

The console downloads everything through the [Spooler](./spooler.md):

| Spool job                       | Output                  | Archived in the File Explorer                  |
| ------------------------------- | ----------------------- | ---------------------------------------------- |
| `print.vehicle_logbook`         | Yearly logbook PDF      | `vehicles/reports` under the vehicle's tenant  |
| `print.vehicle_accident_report` | Accident report PDF     | `vehicles/reports` under the accident's tenant |
| `print.vehicle_attachment`      | Stored photo / document | Already stored under `vehicles/documents`      |

`GET vehicles/{id}/logbook?year=`, `GET vehicles/accidents/{id}/report` and `GET vehicles/attachments/{id}/download` stay as direct downloads for API clients. They are not archived. `GET vehicles/attachments/{id}/preview` serves JPEG, PNG and WebP photos for viewing inside the console (415 for other files); it is a view, not a document download, so it skips the spooler.

## Statistics

`GET vehicles/statistics?from&to[&vehicleId]` returns:

- distance per trip type and the **private share**, the basis of the private use under the logbook method;
- trips and driving time;
- costs: fuel entries that book themselves plus supplier invoice lines of the vehicles, cost per km, energy per unit and average consumption;
- billed travel (converted from each project's billing currency), accidents and their net cost;
- **driver time at internal cost** (admins only, else `null`; PATs also need `employee_profile:admin`): `driverTimeCostNet` values the driving time of business trips at the drivers' internal hourly cost rates ([Employee profiles](./employee-profiles.md#internal-hourly-cost-rate)), `driverTimeUnvaluedMinutes` counts driving minutes without a rate. Calculated, never booked, and not part of `totalCostNet`;
- a monthly series (with `driverTimeCostNet`), per vehicle and, in the "All tenants" view, per tenant.

Amounts are converted into the viewer's functional currency at the document date. Amounts without a rate are left out and listed in `unconverted`. Maintenance record costs are informational; the supplier invoices book them. `GET vehicles/summary` returns the counters of the summary bar.

## Tenants

Every table carries the tenant. With `TENANTS_ALLOW_GLOBAL_VIEWS`, allowlisted tenants pass `viewTenantId`:

- **another tenant id:** read and write that tenant's fleet. Writes run in that tenant's context, so its settings apply.
- **`all`:** read-only aggregate (lists, summary, statistics with a per-tenant breakdown). Writes need one tenant (`400`).

Other tenants get `403` for any foreign `viewTenantId`.

## Access

| Scope                      | Covers                                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `vehicles:admin`           | Vehicles, summary, statistics, fuel, maintenance, drivers and licence checks, accidents, attachments |
| `vehicle_trips:admin`      | Logbook (trips, revisions, tracks, GPX import), logbook PDF, map configuration and geocoding         |
| `vehicle_telematics:admin` | Telematics ingest only (`POST vehicle-telematics/positions`); cannot read or change the logbook      |
| `vehicle_trips:read`       | Business trips of the caller's own projects (customers)                                              |

Admin routes need the admin or manager role. Spooled printouts also need `spooler:admin`.

## Webhooks

`vehicle.created` / `updated` / `deleted`, `vehicle.trip.created` / `updated` / `voided`, `vehicle.fuel_entry.created` / `updated` / `voided`, `vehicle.maintenance.created` / `updated` / `deleted` (plan items) / `due` / `overdue` / `completed`, `vehicle.maintenance_record.deleted`, `vehicle.licence_check.created` / `due` / `overdue` / `deleted`, `vehicle.accident.created` / `updated` / `deleted`, `vehicle.attachment.created` / `deleted`, and `project.effort_billed`. A manual odometer reading emits `vehicle.updated`, attaching a GPX track `vehicle.trip.updated`.

Payloads are thin: ids, internal numbers, states, readings and amounts. Licence plates, VINs, driver names, addresses, coordinates, purposes, licence numbers, insurance data and free texts are never included; drivers appear as `driverUserId`. Trip, fuel entry, accident and licence check events cannot be delivered to `GET` endpoints. Due and overdue events are sent once per due date by the daily job `vehicle-reminders.coordinator` (`BILLING_VEHICLE_REMINDERS_CRON`, default `15 6 * * *` in `BILLING_ACCOUNTING_TIMEZONE`). See [Webhooks](./webhooks.md).

## Action Center

Fleet to-dos (category `fleet`):

- maintenance overdue / due;
- licence checks due, overdue or failed;
- logbook entries to complete;
- open accidents.

## Settings

| Setting                                           | Scope  | Default                               |
| ------------------------------------------------- | ------ | ------------------------------------- |
| `BILLING_VEHICLE_TRIP_EDIT_DAYS`                  | tenant | `7`                                   |
| `BILLING_VEHICLE_POSITION_RETENTION_DAYS`         | tenant | `30`                                  |
| `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS`   | tenant | `6`                                   |
| `BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT`            | tenant | –                                     |
| `BILLING_VEHICLE_ATTACHMENT_MAX_BYTES`            | global | `20971520`                            |
| `BILLING_GEOCODING_ENABLED`                       | global | `true`                                |
| `BILLING_GEOCODING_URL`                           | global | `https://nominatim.openstreetmap.org` |
| `BILLING_GEOCODING_USER_AGENT`, `…_EMAIL`         | global | `Decabill-Fleet/1.0 (self-hosted)`    |
| `BILLING_MAP_TILE_URL`, `BILLING_MAP_ATTRIBUTION` | global | OpenStreetMap                         |
| `BILLING_VEHICLE_REMINDERS_CRON`                  | global | `15 6 * * *`                          |

These settings are changed on the settings page (admin role only, PAT scope `settings:admin`).

## API

All admin routes are under `/admin/billing`:

| Area        | Routes                                                                                                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vehicles    | `GET/POST vehicles`, `GET vehicles/summary`, `GET vehicles/statistics`, `GET/POST/DELETE vehicles/{id}`, `POST vehicles/{id}/odometer`, `GET vehicles/{id}/logbook`, `POST vehicles/{id}/logbook/spool`                    |
| Logbook     | `GET/POST vehicle-trips`, `POST vehicle-trips/import-gpx`, `GET/POST vehicle-trips/{id}`, `POST vehicle-trips/{id}/void`, `GET vehicle-trips/{id}/revisions`, `GET/POST vehicle-trips/{id}/track`                          |
| Telematics  | `POST vehicle-telematics/positions`                                                                                                                                                                                        |
| Fuel        | `GET/POST vehicles/fuel-entries`, `GET/POST vehicles/fuel-entries/{id}`, `POST vehicles/fuel-entries/{id}/void`                                                                                                            |
| Maintenance | `GET/POST vehicles/maintenance/items`, `POST/DELETE vehicles/maintenance/items/{id}`, `POST vehicles/maintenance/items/{id}/complete`, `GET/POST vehicles/maintenance/records`, `DELETE vehicles/maintenance/records/{id}` |
| Drivers     | `GET vehicles/drivers`, `GET/POST vehicles/licence-checks`, `DELETE vehicles/licence-checks/{id}`                                                                                                                          |
| Accidents   | `GET/POST vehicles/accidents`, `GET/POST/DELETE vehicles/accidents/{id}`, `GET vehicles/accidents/{id}/report`, `POST vehicles/accidents/{id}/report/spool`                                                                |
| Files       | `GET/POST vehicles/attachments/{ownerType}/{ownerId}`, `POST vehicles/attachments/{id}/spool`, `GET vehicles/attachments/{id}/download`, `GET vehicles/attachments/{id}/preview`, `DELETE vehicles/attachments/{id}`       |
| Maps        | `GET vehicles/geo/config`, `GET vehicles/geo/search`, `GET vehicles/geo/reverse`                                                                                                                                           |

All lists are paged like the other admin lists: `limit` (1 to 500, default 50), `offset` and `search`, answered as `{ items, total, limit, offset }`. The trip, fuel entry, accident and licence check lists also take an optional `driverUserId` (UUID) to list one driver's records (used by the employee detail page, see [Employee profiles](./employee-profiles.md#detail-page)). Customer route: `GET /projects/{projectId}/trips` (`limit`, `offset`). The full schema is in the [OpenAPI specification](../api-reference/README.md).

## Related documentation

- [Projects](./projects.md)
- [Cost accounting](./cost-accounting.md)
- [Accounting](./accounting.md)
- [Supplier invoices](./supplier-invoices.md)
- [Inventory](./inventory.md)
- [Spooler](./spooler.md)
- [File Explorer](./file-explorer.md)
- [Action Center](./action-center.md)
- [Webhooks](./webhooks.md)
