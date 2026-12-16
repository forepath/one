import { registerIntegratedStackKeyAliases, resetIntegratedStackKeyAliases } from './integrated-provisioning-service';
import { normalizeProvisioningService } from './script-dispatch.utils';

describe('script-dispatch.utils', () => {
  beforeAll(() => {
    registerIntegratedStackKeyAliases('agenstra-controller', { legacyKeys: ['controller'], legacyDefault: true });
    registerIntegratedStackKeyAliases('agenstra-manager', { legacyKeys: ['manager'] });
  });

  afterAll(() => {
    resetIntegratedStackKeyAliases();
  });

  describe('normalizeProvisioningService', () => {
    it('returns stack keys (external ones included), custom and none', () => {
      expect(normalizeProvisioningService('agenstra-manager')).toBe('agenstra-manager');
      expect(normalizeProvisioningService('decabill-billing')).toBe('decabill-billing');
      expect(normalizeProvisioningService('acme-stack')).toBe('acme-stack');
      expect(normalizeProvisioningService('custom')).toBe('custom');
      expect(normalizeProvisioningService('none')).toBe('none');
    });

    it('maps legacy aliases declared by the stacks to canonical ids', () => {
      expect(normalizeProvisioningService('controller')).toBe('agenstra-controller');
      expect(normalizeProvisioningService('manager')).toBe('agenstra-manager');
    });

    it('maps a missing service to the legacy default stack and invalid values to no stack', () => {
      expect(normalizeProvisioningService(undefined)).toBe('agenstra-controller');
      expect(normalizeProvisioningService('Other Value')).toBe('');
    });
  });
});
