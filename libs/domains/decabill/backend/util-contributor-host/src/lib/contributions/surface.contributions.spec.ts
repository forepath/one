import type { Registration } from '@forepath/shared/backend/util-contributors';

import { alertRules, meters, portClaims, serviceConditions, serviceTab } from './surface.contributions';

const registration = { key: 'acme' } as Registration;
const rule = (key: string) => ({
  key,
  name: { en: 'Rule', de: 'Regel' },
  severity: 'warning' as const,
  condition: { type: 'notice' as const, code: 'acme.down' },
});
const condition = (name: string) => ({ name, severity: 'warning' as const, scope: 'acme:read', select: 'SELECT 1' });

describe('surfaces of add-ons', () => {
  it('declare what they add', () => {
    expect(serviceTab({ id: 'acme', label: 'Acme', order: 10 })).toEqual({
      type: 'decabill.service-tab',
      value: { id: 'acme', label: 'Acme', order: 10 },
    });
  });

  it('take the ports of an add-on', () => {
    expect(portClaims({ listPortClaims: async () => [] }).type).toBe('decabill.port-claims');
  });

  it('refuse a tab without a name', () => {
    expect(serviceTab.validate?.({ id: 'acme', label: '', order: 10 }, registration)).toContain('label');
    expect(serviceTab.validate?.({ id: 'acme', label: 'Acme', order: 10 }, registration)).toBeNull();
  });

  it('refuse meters without a definition', () => {
    expect(meters.validate?.({ definitions: [], collectMeters: async () => [] }, registration)).toContain('no meter');
  });

  it('refuse two alert rules with the same key', () => {
    expect(alertRules.validate?.([rule('down'), rule('down')], registration)).toContain('"down"');
    expect(alertRules.validate?.([rule('down'), rule('slow')], registration)).toBeNull();
  });

  it('refuse conditions that no task can be named after', () => {
    expect(serviceConditions.validate?.([condition('Bad name')], registration)).toContain('"Bad name"');
    expect(serviceConditions.validate?.([condition('acme_down')], registration)).toBeNull();
  });
});
