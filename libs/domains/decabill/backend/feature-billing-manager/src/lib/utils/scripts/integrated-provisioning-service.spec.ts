import {
  ProvisioningServiceType,
  canonicalizeIntegratedProvisioningService,
  canonicalizeProvisioningService,
  isIntegratedStackKey,
  legacyDefaultIntegratedStackKey,
  registerIntegratedStackKeyAliases,
  resetIntegratedStackKeyAliases,
} from './integrated-provisioning-service';

describe('integrated-provisioning-service', () => {
  beforeEach(() => {
    resetIntegratedStackKeyAliases();
  });

  afterAll(() => {
    resetIntegratedStackKeyAliases();
  });

  describe('isIntegratedStackKey', () => {
    it('accepts contributor-style keys and rejects reserved or invalid ids', () => {
      expect(isIntegratedStackKey('agenstra-controller')).toBe(true);
      expect(isIntegratedStackKey('my-stack2')).toBe(true);
      expect(isIntegratedStackKey('custom')).toBe(false);
      expect(isIntegratedStackKey('none')).toBe(false);
      expect(isIntegratedStackKey('Bad Key')).toBe(false);
      expect(isIntegratedStackKey('1stack')).toBe(false);
      expect(isIntegratedStackKey(undefined)).toBe(false);
    });
  });

  describe('canonicalizeIntegratedProvisioningService', () => {
    it('returns any syntactically valid key (external stacks included)', () => {
      expect(canonicalizeIntegratedProvisioningService('agenstra-controller')).toBe('agenstra-controller');
      expect(canonicalizeIntegratedProvisioningService(' acme-stack ')).toBe('acme-stack');
    });

    it('maps legacy aliases declared by stacks', () => {
      registerIntegratedStackKeyAliases('agenstra-controller', { legacyKeys: ['controller'] });
      registerIntegratedStackKeyAliases('agenstra-manager', { legacyKeys: ['manager'] });

      expect(canonicalizeIntegratedProvisioningService('controller')).toBe('agenstra-controller');
      expect(canonicalizeIntegratedProvisioningService('manager')).toBe('agenstra-manager');
    });

    it('ignores invalid aliases', () => {
      registerIntegratedStackKeyAliases('agenstra-controller', { legacyKeys: ['Not Valid', 'agenstra-controller'] });

      expect(canonicalizeIntegratedProvisioningService('Not Valid')).toBeNull();
    });

    it('returns null for empty, reserved and invalid values', () => {
      expect(canonicalizeIntegratedProvisioningService('')).toBeNull();
      expect(canonicalizeIntegratedProvisioningService('custom')).toBeNull();
      expect(canonicalizeIntegratedProvisioningService('none')).toBeNull();
      expect(canonicalizeIntegratedProvisioningService('a b')).toBeNull();
      expect(canonicalizeIntegratedProvisioningService(null)).toBeNull();
    });
  });

  describe('canonicalizeProvisioningService', () => {
    it('keeps custom and none', () => {
      expect(canonicalizeProvisioningService('custom')).toBe(ProvisioningServiceType.Custom);
      expect(canonicalizeProvisioningService('none')).toBe(ProvisioningServiceType.None);
    });

    it('maps stack keys and aliases', () => {
      registerIntegratedStackKeyAliases('agenstra-manager', { legacyKeys: ['manager'] });

      expect(canonicalizeProvisioningService('decabill-billing')).toBe('decabill-billing');
      expect(canonicalizeProvisioningService('manager')).toBe('agenstra-manager');
    });

    it('maps a missing service to the legacy default stack', () => {
      expect(canonicalizeProvisioningService(undefined)).toBe('');

      registerIntegratedStackKeyAliases('agenstra-controller', { legacyDefault: true });

      expect(legacyDefaultIntegratedStackKey()).toBe('agenstra-controller');
      expect(canonicalizeProvisioningService(undefined)).toBe('agenstra-controller');
      expect(canonicalizeProvisioningService('  ')).toBe('agenstra-controller');
    });

    it('returns an empty id for invalid values (no stack matches)', () => {
      registerIntegratedStackKeyAliases('agenstra-controller', { legacyDefault: true });

      expect(canonicalizeProvisioningService('Not A Key')).toBe('');
    });
  });
});
