import {
  buildAgentControllerScriptFromRequest,
  buildMergedClientEndpointAllowedHosts,
} from './agent-controller-config.utils';

describe('agent-controller-config.utils', () => {
  describe('buildMergedClientEndpointAllowedHosts', () => {
    it('returns * when no explicit hosts (billing default)', () => {
      expect(buildMergedClientEndpointAllowedHosts('Sub.EXAMPLE.com')).toBe('*');
    });

    it('merges explicit hosts after FQDN and dedupes', () => {
      expect(buildMergedClientEndpointAllowedHosts('a.example.com', 'partner.net, a.example.com')).toBe(
        'a.example.com,partner.net',
      );
    });

    it('returns * when explicit list includes wildcard', () => {
      expect(buildMergedClientEndpointAllowedHosts('a.example.com', 'partner.net,*')).toBe('*');
    });
  });

  describe('buildAgentControllerScriptFromRequest', () => {
    it('sets host.fqdn and cors.origin from hostname and baseDomain', () => {
      const config = buildAgentControllerScriptFromRequest(
        { authenticationMethod: 'users' },
        'awesome-armadillo-abc12',
        'spirde.com',
      );

      expect(config.host.hostname).toBe('awesome-armadillo-abc12');
      expect(config.host.fqdn).toBe('awesome-armadillo-abc12.spirde.com');
      expect(config.backend.cors.origin).toBe('https://awesome-armadillo-abc12.spirde.com');
      expect(config.frontend.port).toBe(4100);
    });

    it('defaults baseDomain to spirde.com when not provided', () => {
      const config = buildAgentControllerScriptFromRequest({}, 'foo');

      expect(config.host.fqdn).toBe('foo.spirde.com');
    });

    it('generates random encryptionKey and jwtSecret', () => {
      const config1 = buildAgentControllerScriptFromRequest({}, 'host1');
      const config2 = buildAgentControllerScriptFromRequest({}, 'host2');

      expect(config1.backend.encryption.encryptionKey).toBeTruthy();
      expect(config1.backend.encryption.jwtSecret).toBeTruthy();
      expect(config1.backend.encryption.encryptionKey).not.toBe(config2.backend.encryption.encryptionKey);
      expect(config1.backend.encryption.jwtSecret).not.toBe(config2.backend.encryption.jwtSecret);
    });

    it('derives MCP OAuth public base URL from FQDN and generates a callback secret', () => {
      const config1 = buildAgentControllerScriptFromRequest({}, 'awesome-armadillo-abc12', 'spirde.com');
      const config2 = buildAgentControllerScriptFromRequest({}, 'other-host', 'spirde.com');

      expect(config1.backend.mcpOAuth?.publicBaseUrl).toBe('http://awesome-armadillo-abc12.spirde.com:3100');
      expect(config1.backend.mcpOAuth?.callbackSecret).toBeTruthy();
      expect(config1.backend.mcpOAuth?.callbackSecret).not.toBe(config2.backend.mcpOAuth?.callbackSecret);
    });

    it('sets provisioning tokens from effectiveConfig when provided', () => {
      const config = buildAgentControllerScriptFromRequest(
        {
          hetznerApiToken: 'secret-hetzner',
          digitaloceanApiToken: 'secret-do',
        },
        'host1',
      );

      expect(config.backend.provisioning?.hetznerApiToken).toBe('secret-hetzner');
      expect(config.backend.provisioning?.digitaloceanApiToken).toBe('secret-do');
    });

    it('defaults provisioning tokens to empty string when not provided', () => {
      const config = buildAgentControllerScriptFromRequest({}, 'host1');

      expect(config.backend.provisioning?.hetznerApiToken).toBe('');
      expect(config.backend.provisioning?.digitaloceanApiToken).toBe('');
    });

    it('sets ssh.publicKey from effectiveConfig.sshPublicKey when provided', () => {
      const config = buildAgentControllerScriptFromRequest(
        { sshPublicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIexample user@host' },
        'host1',
      );

      expect(config.ssh.publicKey).toBe('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIexample user@host');
    });

    it('defaults ssh.publicKey to empty string when not provided', () => {
      const config = buildAgentControllerScriptFromRequest({}, 'host1');

      expect(config.ssh.publicKey).toBe('');
    });

    it('defaults backend.clientEndpoint SSRF/TLS options for provisioned stacks', () => {
      const config = buildAgentControllerScriptFromRequest({ authenticationMethod: 'users' }, 'host1');

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('*');
      expect(config.backend.clientEndpoint?.tlsRejectUnauthorized).toBe(true);
      expect(config.backend.clientEndpoint?.allowInsecureHttp).toBe(false);
    });

    it('sets backend.clientEndpoint.allowedHosts from effectiveConfig.clientEndpointAllowedHosts', () => {
      const config = buildAgentControllerScriptFromRequest(
        {
          authenticationMethod: 'users',
          clientEndpointAllowedHosts: 'agent.partner.example,am.other.net',
        },
        'host1',
      );

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('host1.spirde.com,agent.partner.example,am.other.net');
    });

    it('trims clientEndpointAllowedHosts', () => {
      const config = buildAgentControllerScriptFromRequest({ clientEndpointAllowedHosts: '  example.com  ' }, 'host1');

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('host1.spirde.com,example.com');
    });

    it('prefers security.clientEndpointAllowedHosts over top-level clientEndpointAllowedHosts', () => {
      const config = buildAgentControllerScriptFromRequest(
        {
          clientEndpointAllowedHosts: 'top.example',
          security: { clientEndpointAllowedHosts: '  sec.example  ' },
        },
        'host1',
      );

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('host1.spirde.com,sec.example');
    });

    it('honors explicit allow-all when requestedConfig sets *', () => {
      const config = buildAgentControllerScriptFromRequest({ clientEndpointAllowedHosts: '*' }, 'host1');

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('*');
    });

    it('maps security.clientEndpoint* flags into backend.clientEndpoint', () => {
      const config = buildAgentControllerScriptFromRequest(
        {
          security: {
            clientEndpointAllowInsecureHttp: true,
            clientEndpointTlsRejectUnauthorized: false,
          },
        },
        'host1',
      );

      expect(config.backend.clientEndpoint?.allowInsecureHttp).toBe(true);
      expect(config.backend.clientEndpoint?.tlsRejectUnauthorized).toBe(false);
    });
  });
});
