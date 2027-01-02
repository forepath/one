import { SPOOL_KINDS } from '@decabill/output-api';

import { SpoolKindsService } from './spool-kinds.service';

describe('SpoolKindsService', () => {
  class Labels {}
  const handler = { run: jest.fn() };
  const kind = { kind: 'print.inventory_labels', scopes: ['inventory:admin'], handler: Labels } as never;
  const registrations = { contributions: jest.fn(() => [{ registration: {}, value: kind }]) };
  const moduleRef = { get: jest.fn(() => handler) };
  const kinds = new SpoolKindsService(registrations as never, moduleRef as never);

  it('finds who creates something, wherever the class is', () => {
    expect(kinds.find('print.inventory_labels')).toBe(kind);
    expect(kinds.findHandler('print.inventory_labels')).toBe(handler);
    expect(moduleRef.get).toHaveBeenCalledWith(Labels, { strict: false });
    expect(registrations.contributions).toHaveBeenCalledWith(SPOOL_KINDS);
  });

  it('knows nothing of kinds without an owner', () => {
    expect(kinds.find('print.vehicle_logbook')).toBeNull();
    expect(kinds.findHandler('print.vehicle_logbook')).toBeNull();
  });
});
