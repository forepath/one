export const VEHICLES_SCOPES = [
  // Fleet: vehicles, fuel / charging, maintenance, licence checks, accidents and their files, statistics
  'vehicles:admin',
  // Fleet logbook: trips, revisions, tracks, GPX import, logbook PDF, geocoding; read = business trips of the
  // caller's own projects (customers)
  'vehicle_trips:read',
  'vehicle_trips:admin',
  // Telematics ingest only (positions and odometer readings): for telematics tokens that need nothing else
  'vehicle_telematics:admin',
] as const;
