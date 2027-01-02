import { buildAgentManagerScriptFromRequest } from './agent-manager-config.utils';

describe('agent-manager-config.utils', () => {
  describe('buildAgentManagerScriptFromRequest', () => {
    it('sets host.fqdn and defaults cors.origin to *', () => {
      const config = buildAgentManagerScriptFromRequest(
        { authenticationMethod: 'api-key' },
        'awesome-armadillo-abc12',
        'spirde.com',
      );

      expect(config.host.hostname).toBe('awesome-armadillo-abc12');
      expect(config.host.fqdn).toBe('awesome-armadillo-abc12.spirde.com');
      expect(config.backend.cors.origin).toBe('*');
    });

    it('defaults baseDomain to spirde.com when not provided', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'foo');

      expect(config.host.fqdn).toBe('foo.spirde.com');
    });

    it('coerces authenticationMethod users to api-key', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'users' }, 'host1');

      expect(config.backend.authentication.authenticationMethod).toBe('api-key');
    });

    it('keeps authenticationMethod api-key and oidc', () => {
      const configApiKey = buildAgentManagerScriptFromRequest(
        { authenticationMethod: 'api-key', staticApiKey: 'key123' },
        'host1',
      );

      expect(configApiKey.backend.authentication.authenticationMethod).toBe('api-key');
      expect(configApiKey.backend.authentication.staticApiKey).toBe('key123');

      const configOidc = buildAgentManagerScriptFromRequest(
        {
          authenticationMethod: 'oidc',
          oidc: { issuer: 'https://idp.example.com/realms/r', clientId: 'c', clientSecret: 's' },
        },
        'host1',
      );

      expect(configOidc.backend.authentication.authenticationMethod).toBe('oidc');
      expect(configOidc.backend.authentication.oidc?.issuer).toBe('https://idp.example.com/realms/r');
      expect(configOidc.backend.authentication.oidc?.clientId).toBe('c');
    });

    it.each(['saml', 'keycloak', 'users', undefined])('coerces authenticationMethod %s to api-key', (method) => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: method }, 'host1');

      expect(config.backend.authentication.authenticationMethod).toBe('api-key');
    });

    it('does not include provisioning or disableSignup in config shape', () => {
      const config = buildAgentManagerScriptFromRequest(
        { authenticationMethod: 'api-key', hetznerApiToken: 'ignored', disableSignup: true },
        'host1',
      );

      expect(config.backend).toBeDefined();
      expect((config.backend as Record<string, unknown>).provisioning).toBeUndefined();
      expect((config.backend.authentication as Record<string, unknown>).disableSignup).toBeUndefined();
    });

    it('generates random encryptionKey and jwtSecret', () => {
      const config1 = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'host1');
      const config2 = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'host2');

      expect(config1.backend.encryption.contextTokenSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(config1.backend.encryption.contextTokenSecret).not.toBe(config2.backend.encryption.contextTokenSecret);
      expect(config1.backend.encryption.encryptionKey).toBeTruthy();
      expect(config1.backend.encryption.jwtSecret).toBeTruthy();
      expect(config1.backend.encryption.encryptionKey).not.toBe(config2.backend.encryption.encryptionKey);
      expect(config1.backend.encryption.jwtSecret).not.toBe(config2.backend.encryption.jwtSecret);
    });

    it('includes git config when request has git', () => {
      const config = buildAgentManagerScriptFromRequest(
        {
          authenticationMethod: 'api-key',
          git: {
            repositoryUrl: 'https://github.com/org/repo.git',
            username: 'gituser',
            token: 'pat',
            commitAuthorName: 'Bot',
            commitAuthorEmail: 'bot@example.com',
          },
        },
        'host1',
      );

      expect(config.backend.git).toBeDefined();
      expect(config.backend.git?.repositoryUrl).toBe('https://github.com/org/repo.git');
      expect(config.backend.git?.username).toBe('gituser');
      expect(config.backend.git?.token).toBe('pat');
      expect(config.backend.git?.commitAuthorName).toBe('Bot');
      expect(config.backend.git?.commitAuthorEmail).toBe('bot@example.com');
      expect(config.backend.git?.setupMode).toBe('clone');
    });

    it('includes git setupMode empty when request specifies empty repository', () => {
      const config = buildAgentManagerScriptFromRequest(
        {
          authenticationMethod: 'api-key',
          git: { setupMode: 'empty' },
        },
        'host1',
      );

      expect(config.backend.git?.setupMode).toBe('empty');
      expect(config.backend.git?.repositoryUrl).toBe('');
    });

    it('omits backend.git when request has no git', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'host1');

      expect(config.backend.git).toBeUndefined();
    });

    it('sets ssh.publicKey from effectiveConfig.sshPublicKey when provided', () => {
      const config = buildAgentManagerScriptFromRequest(
        { authenticationMethod: 'api-key', sshPublicKey: 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ user@host' },
        'host1',
      );

      expect(config.ssh.publicKey).toBe('ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ user@host');
    });

    it('defaults ssh.publicKey to empty string when not provided', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'host1');

      expect(config.ssh.publicKey).toBe('');
    });
  });
});
