import { buildDecabillBillingScriptFromRequest } from './decabill-billing-config.utils';

describe('decabill-billing-config.utils', () => {
  describe('buildDecabillBillingScriptFromRequest', () => {
    it('sets host.fqdn, cors, and billingFrontendUrl from hostname and baseDomain', () => {
      const config = buildDecabillBillingScriptFromRequest(
        { authenticationMethod: 'users' },
        'awesome-armadillo-abc12',
        'spirde.com',
      );

      expect(config.host.hostname).toBe('awesome-armadillo-abc12');
      expect(config.host.fqdn).toBe('awesome-armadillo-abc12.spirde.com');
      expect(config.backend.cors.origin).toBe('https://awesome-armadillo-abc12.spirde.com');
      expect(config.backend.billingFrontendUrl).toBe('https://awesome-armadillo-abc12.spirde.com');
      expect(config.backend.port).toBe(3200);
      expect(config.frontend.port).toBe(4202);
      expect(config.backend.websocketNamespace).toBe('socket/billing');
    });

    it('generates random encryptionKey, jwtSecret, fileSigningSecret, and database password', () => {
      const config1 = buildDecabillBillingScriptFromRequest({}, 'host1');
      const config2 = buildDecabillBillingScriptFromRequest({}, 'host2');

      expect(config1.backend.encryption.encryptionKey).toBeTruthy();
      expect(config1.backend.encryption.jwtSecret).toBeTruthy();
      expect(config1.backend.encryption.fileSigningSecret).toBeTruthy();
      expect(config1.backend.database?.password).toBeTruthy();
      expect(config1.backend.encryption.encryptionKey).not.toBe(config2.backend.encryption.encryptionKey);
      expect(config1.backend.encryption.fileSigningSecret).not.toBe(config2.backend.encryption.fileSigningSecret);
      expect(config1.backend.database?.password).not.toBe(config2.backend.database?.password);
      expect(config1.backend.rateLimit.enabled).toBe(true);
    });

    it('sets provisioning tokens from effectiveConfig when provided', () => {
      const config = buildDecabillBillingScriptFromRequest(
        {
          hetznerApiToken: 'secret-hetzner',
          digitaloceanApiToken: 'secret-do',
        },
        'host1',
      );

      expect(config.backend.provisioning?.hetznerApiToken).toBe('secret-hetzner');
      expect(config.backend.provisioning?.digitaloceanApiToken).toBe('secret-do');
    });

    it('defaults ssh.publicKey to empty string when not provided', () => {
      const config = buildDecabillBillingScriptFromRequest({}, 'host1');

      expect(config.ssh.publicKey).toBe('');
    });
  });
});
