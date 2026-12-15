import { normalizeProvisioningService } from './script-dispatch.utils';

describe('script-dispatch.utils', () => {
  describe('normalizeProvisioningService', () => {
    it('returns manager, decabill-billing, and custom when specified', () => {
      expect(normalizeProvisioningService('agenstra-manager')).toBe('agenstra-manager');
      expect(normalizeProvisioningService('decabill-billing')).toBe('decabill-billing');
      expect(normalizeProvisioningService('custom')).toBe('custom');
    });

    it('maps legacy controller and manager aliases to canonical ids', () => {
      expect(normalizeProvisioningService('controller')).toBe('agenstra-controller');
      expect(normalizeProvisioningService('manager')).toBe('agenstra-manager');
    });

    it('defaults to controller for unknown values on read paths', () => {
      expect(normalizeProvisioningService(undefined)).toBe('agenstra-controller');
      expect(normalizeProvisioningService('other')).toBe('agenstra-controller');
    });
  });
});
