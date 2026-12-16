import { spawnSync } from 'child_process';

import { SSHD_HARDENING_DROP_IN_PATH } from '../../utils/scripts/ssh-hardening.utils';

import {
  buildAgentControllerUpdateCommand,
  buildBillingProvisioningScript,
  buildProvisioningConfigFromRequest,
  buildMergedClientEndpointAllowedHosts,
  Script,
} from './agent-controller.utils';

describe('cloud-init.utils', () => {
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

  describe('buildProvisioningConfigFromRequest', () => {
    it('sets host.fqdn and cors.origin from hostname and baseDomain', () => {
      const config = buildProvisioningConfigFromRequest(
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
      const config = buildProvisioningConfigFromRequest({}, 'foo');

      expect(config.host.fqdn).toBe('foo.spirde.com');
    });

    it('generates random encryptionKey and jwtSecret', () => {
      const config1 = buildProvisioningConfigFromRequest({}, 'host1');
      const config2 = buildProvisioningConfigFromRequest({}, 'host2');

      expect(config1.backend.encryption.encryptionKey).toBeTruthy();
      expect(config1.backend.encryption.jwtSecret).toBeTruthy();
      expect(config1.backend.encryption.encryptionKey).not.toBe(config2.backend.encryption.encryptionKey);
      expect(config1.backend.encryption.jwtSecret).not.toBe(config2.backend.encryption.jwtSecret);
    });

    it('derives MCP OAuth public base URL from FQDN and generates a callback secret', () => {
      const config1 = buildProvisioningConfigFromRequest({}, 'awesome-armadillo-abc12', 'spirde.com');
      const config2 = buildProvisioningConfigFromRequest({}, 'other-host', 'spirde.com');

      expect(config1.backend.mcpOAuth?.publicBaseUrl).toBe('http://awesome-armadillo-abc12.spirde.com:3100');
      expect(config1.backend.mcpOAuth?.callbackSecret).toBeTruthy();
      expect(config1.backend.mcpOAuth?.callbackSecret).not.toBe(config2.backend.mcpOAuth?.callbackSecret);
    });

    it('sets provisioning tokens from effectiveConfig when provided', () => {
      const config = buildProvisioningConfigFromRequest(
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
      const config = buildProvisioningConfigFromRequest({}, 'host1');

      expect(config.backend.provisioning?.hetznerApiToken).toBe('');
      expect(config.backend.provisioning?.digitaloceanApiToken).toBe('');
    });

    it('sets ssh.publicKey from effectiveConfig.sshPublicKey when provided', () => {
      const config = buildProvisioningConfigFromRequest(
        { sshPublicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIexample user@host' },
        'host1',
      );

      expect(config.ssh.publicKey).toBe('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIexample user@host');
    });

    it('defaults ssh.publicKey to empty string when not provided', () => {
      const config = buildProvisioningConfigFromRequest({}, 'host1');

      expect(config.ssh.publicKey).toBe('');
    });

    it('defaults backend.clientEndpoint SSRF/TLS options for provisioned stacks', () => {
      const config = buildProvisioningConfigFromRequest({ authenticationMethod: 'users' }, 'host1');

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('*');
      expect(config.backend.clientEndpoint?.tlsRejectUnauthorized).toBe(true);
      expect(config.backend.clientEndpoint?.allowInsecureHttp).toBe(false);
    });

    it('sets backend.clientEndpoint.allowedHosts from effectiveConfig.clientEndpointAllowedHosts', () => {
      const config = buildProvisioningConfigFromRequest(
        {
          authenticationMethod: 'users',
          clientEndpointAllowedHosts: 'agent.partner.example,am.other.net',
        },
        'host1',
      );

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('host1.spirde.com,agent.partner.example,am.other.net');
    });

    it('trims clientEndpointAllowedHosts', () => {
      const config = buildProvisioningConfigFromRequest({ clientEndpointAllowedHosts: '  example.com  ' }, 'host1');

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('host1.spirde.com,example.com');
    });

    it('prefers security.clientEndpointAllowedHosts over top-level clientEndpointAllowedHosts', () => {
      const config = buildProvisioningConfigFromRequest(
        {
          clientEndpointAllowedHosts: 'top.example',
          security: { clientEndpointAllowedHosts: '  sec.example  ' },
        },
        'host1',
      );

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('host1.spirde.com,sec.example');
    });

    it('honors explicit allow-all when requestedConfig sets *', () => {
      const config = buildProvisioningConfigFromRequest({ clientEndpointAllowedHosts: '*' }, 'host1');

      expect(config.backend.clientEndpoint?.allowedHosts).toBe('*');
    });

    it('maps security.clientEndpoint* flags into backend.clientEndpoint', () => {
      const config = buildProvisioningConfigFromRequest(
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

  describe('buildBillingProvisioningScript', () => {
    it('produces nginx config with api location and agent-controller', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: {
            authenticationMethod: 'users',
            disableSignup: false,
          },
          encryption: { encryptionKey: 'key', jwtSecret: 'secret' },
          smtp: {
            host: 'mailhog',
            port: 1025,
            user: '',
            password: '',
            from: 'noreply@localhost',
          },
          cors: { origin: 'https://test.spirde.com' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('location /api/');
      // sshd hardening drop-in is written and validated before sshd restarts (overrides image drop-ins).
      expect(script).toContain(`cat > ${SSHD_HARDENING_DROP_IN_PATH} <<'SSHD_HARDENING_EOF'`);
      expect(script).toContain('PasswordAuthentication no\nKbdInteractiveAuthentication no\nSSHD_HARDENING_EOF');
      expect(script.indexOf('sshd -t')).toBeLessThan(script.indexOf('systemctl restart ssh'));
      expect(script.indexOf(SSHD_HARDENING_DROP_IN_PATH)).toBeLessThan(script.indexOf('sshd -t'));

      expect(script).toContain('location /socket/');
      expect(script).toContain('location /socket.io/');
      expect(script).toContain('agent-controller-api');
      expect(script).toContain("WEBSOCKET_NAMESPACE: 'socket/clients'");
      expect(script).not.toContain('WEBSOCKET_PORT');
      expect(script).toContain('"console"');
      expect(script).toContain('"websocket":"https://test.spirde.com/socket/clients"');
      expect(script).toContain('"restApi":"https://test.spirde.com:443/api"');
      expect(script).toContain('"authentication":{"config"');
      expect(script).not.toContain('"controller"');
      expect(script).not.toContain('"restApiUrl"');
      expect(script).not.toContain('"websocketUrl"');
      expect(script).toContain('CONFIG_ALLOWED_HOSTS: test.spirde.com');
      expect(script).toContain("CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED: 'true'");
      expect(script).toContain("CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP: 'false'");
      expect(script).toContain("CLIENT_ENDPOINT_ALLOWED_HOSTS: '*'");
      expect(script).toContain("CORS_ORIGIN: 'https://test.spirde.com'");
      expect(script).toContain("CSP_ENFORCE: 'true'");
    });

    it('embeds MCP OAuth public base URL and callback secret in backend environment', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: {
            authenticationMethod: 'users',
            disableSignup: false,
          },
          encryption: { encryptionKey: 'key', jwtSecret: 'secret' },
          mcpOAuth: {
            publicBaseUrl: 'http://test.spirde.com:3100',
            callbackSecret: 'mcp-oauth-secret',
          },
          smtp: {
            host: 'mailhog',
            port: 1025,
            user: '',
            password: '',
            from: 'noreply@localhost',
          },
          cors: { origin: 'https://test.spirde.com' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain("MCP_OAUTH_PUBLIC_BASE_URL: 'http://test.spirde.com:3100'");
      expect(script).toContain('MCP_OAUTH_CALLBACK_SECRET: mcp-oauth-secret');
    });

    it('generates a compose stack with valkey, opensearch, and api/worker/scheduler split', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: {
            authenticationMethod: 'users',
            disableSignup: false,
          },
          encryption: { encryptionKey: 'key', jwtSecret: 'secret' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('valkey:');
      expect(script).toContain('opensearch:');
      expect(script).toContain('pgvector/pgvector:pg16');
      expect(script).toContain('docker.io/valkey/valkey:9.0.6-alpine');
      expect(script).toContain('nginx:alpine');
      expect(script).toContain('opensearchproject/opensearch:2.19.1');
      expect(script).toContain('container_name: agent-controller-opensearch');
      expect(script).toContain('backend-agent-controller-worker:');
      expect(script).toContain('backend-agent-controller-scheduler:');

      expect(script).toContain('QUEUE_ROLE: api');
      expect(script).toContain('QUEUE_ROLE: worker');
      expect(script).toContain('QUEUE_ROLE: scheduler');

      expect(script).toContain('VALKEY_HOST: valkey');
      expect(script).toContain('VALKEY_PORT: 6379');
      expect(script).toContain('OPENSEARCH_HOST: opensearch');
      expect(script).toContain("OPENSEARCH_NODE: 'http://opensearch:9200'");
      expect(script).toContain('OPENSEARCH_INDEX_PREFIX: agenstra');
      expect(script).toContain("SEARCH_REINDEX_INTERVAL: '15m'");
      expect(script).toContain('vm.max_map_count=262144');
      expect(script).not.toContain('9200:9200');
      expect(script).toContain('EGRESS_EVENTS_INGEST_INTERVAL_MS: 30000');
      expect(script).toContain('CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS: 120000');
      expect(script).toContain('KNOWLEDGE_EMBEDDINGS_REINDEX_INTERVAL_MS: 3600000');
    });

    it('embeds custom CLIENT_ENDPOINT_ALLOWED_HOSTS in backend-agent-controller environment', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: {
            authenticationMethod: 'users',
            disableSignup: false,
          },
          encryption: { encryptionKey: 'key', jwtSecret: 'secret' },
          smtp: {
            host: 'mailhog',
            port: 1025,
            user: '',
            password: '',
            from: 'noreply@localhost',
          },
          cors: { origin: 'https://test.spirde.com' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
          clientEndpoint: { allowedHosts: 'customer-am.example.com' },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain("CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED: 'true'");
      expect(script).toContain("CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP: 'false'");
      expect(script).toContain('CLIENT_ENDPOINT_ALLOWED_HOSTS: customer-am.example.com');
      expect(script).toContain('backend-agent-controller:');
    });

    it('embeds relaxed TLS and insecure-HTTP overrides when clientEndpoint flags are set', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: {
            authenticationMethod: 'users',
            disableSignup: false,
          },
          encryption: { encryptionKey: 'key', jwtSecret: 'secret' },
          smtp: {
            host: 'mailhog',
            port: 1025,
            user: '',
            password: '',
            from: 'noreply@localhost',
          },
          cors: { origin: 'https://test.spirde.com' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
          clientEndpoint: {
            allowedHosts: '*',
            allowInsecureHttp: true,
            tlsRejectUnauthorized: false,
          },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain("CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED: 'false'");
      expect(script).toContain("CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP: 'true'");
    });

    it('configures certbot webroot, letsencrypt paths and renewal for fqdn', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'my-instance', fqdn: 'my-instance.example.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: {
            authenticationMethod: 'users',
            disableSignup: false,
          },
          encryption: { encryptionKey: 'k', jwtSecret: 's' },
          smtp: { host: 'm', port: 1025, user: '', password: '', from: 'n@l' },
          cors: { origin: '' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('certbot certonly --webroot');
      expect(script).toContain('/opt/certbot');
      expect(script).toContain('/.well-known/acme-challenge/');
      expect(script).toContain('/etc/letsencrypt/live/my-instance.example.com/fullchain.pem');
      expect(script).toContain('/etc/letsencrypt/live/my-instance.example.com/privkey.pem');
      expect(script).toContain('/usr/local/bin/certbot renew -q --deploy-hook');
      expect(script).toContain('docker exec agent-controller-nginx nginx -s reload');
      expect(script).toContain('systemctl enable --now agent-controller-certbot.timer');
      expect(script).toContain('subjectAltName=DNS:my-instance.example.com');
      expect(script).toContain('CN=my-instance.example.com');
      expect(script).toContain("CLIENT_ENDPOINT_ALLOWED_HOSTS: '*'");
    });

    it('includes ssh.publicKey in authorized_keys in the script when set', () => {
      const key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIexample user@host';
      const config: Script = {
        ssh: { publicKey: key },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'users', disableSignup: false },
          encryption: { encryptionKey: 'k', jwtSecret: 's' },
          smtp: { host: 'm', port: 1025, user: '', password: '', from: 'n@l' },
          cors: { origin: '' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('/root/.ssh/authorized_keys');
      expect(script).toContain(key);
    });

    it('configures OpenSSH server with sshd_config and restarts service', () => {
      const config: Script = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        frontend: { host: '0.0.0.0', port: 4100, nodeEnv: 'production', defaultLocale: 'en' },
        backend: {
          host: '0.0.0.0',
          port: 3100,
          websocketNamespace: 'socket/clients',
          nodeEnv: 'production',
          defaultLocale: 'en',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'users', disableSignup: false },
          encryption: { encryptionKey: 'k', jwtSecret: 's' },
          smtp: { host: 'm', port: 1025, user: '', password: '', from: 'n@l' },
          cors: { origin: '' },
          rateLimit: { enabled: false, ttl: 60, limit: 100 },
        },
      };
      const b64 = buildBillingProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('/etc/ssh/sshd_config');
      expect(script).toContain('PermitRootLogin yes');
      expect(script).toContain('PasswordAuthentication no');
      expect(script).toContain('Configuring SSH access');
      expect(script).toContain('systemctl restart ssh');
    });
  });

  describe('buildAgentControllerUpdateCommand', () => {
    it('returns a command that logs to agent-controller-update.log and runs docker compose up -d --pull=always', () => {
      const cmd = buildAgentControllerUpdateCommand();

      expect(cmd).toContain('/var/log/agent-controller-update.log');
      expect(cmd).toContain('cd /opt/agent-controller');
      expect(cmd).toContain('docker compose up -d --pull=always');
      expect(cmd).toContain('ERROR: Update failed');
    });

    it('never runs compose outside the application directory', () => {
      const harness = `cd() { return 1; }; tee() { cat; }; docker() { echo compose-ran; return 0; }; ${buildAgentControllerUpdateCommand()}`;

      for (const shell of ['bash', 'sh']) {
        const result = spawnSync(shell, ['-c', harness], { encoding: 'utf-8' });

        expect(result.status).toBe(1);
        expect(result.stdout).not.toContain('compose-ran');
      }
    });

    it('fails when docker compose fails and completes when it succeeds (exit status not masked by tee)', () => {
      for (const [composeRc, expectedStatus] of [
        [3, 1],
        [0, 0],
      ] as const) {
        const harness = `cd() { command cd /tmp; }; tee() { cat; }; docker() { [ "$1" = compose ] && return ${composeRc}; return 0; }; ${buildAgentControllerUpdateCommand()}`;

        for (const shell of ['bash', 'sh']) {
          const result = spawnSync(shell, ['-c', harness], { encoding: 'utf-8' });

          expect(result.status).toBe(expectedStatus);
          expect(result.stdout).toContain(expectedStatus === 0 ? 'Update completed' : 'ERROR: Update failed');
        }
      }
    });
  });

  describe('external authentication (oidc / saml)', () => {
    const decode = (b64: string): string => Buffer.from(b64, 'base64').toString('utf-8');

    it('emits OIDC env and an oidc console config using the frontend client', () => {
      const config = buildProvisioningConfigFromRequest(
        {
          authenticationMethod: 'oidc',
          oidc: {
            issuer: 'https://idp.example.com/realms/r',
            clientId: 'api-client',
            clientSecret: 'api-secret',
            audience: 'api-client',
            frontendClientId: 'console',
          },
        },
        'host1',
        'example.com',
      );

      expect(config.backend.authentication.authenticationMethod).toBe('oidc');

      const script = decode(buildBillingProvisioningScript(config));

      expect(script).toContain('AUTHENTICATION_METHOD: oidc');
      expect(script).toContain("OIDC_ISSUER: 'https://idp.example.com/realms/r'");
      expect(script).toContain('OIDC_CLIENT_ID: api-client');
      expect(script).toContain('OIDC_CLIENT_SECRET: api-secret');
      expect(script).toContain('OIDC_AUDIENCE: api-client');
      // Only tokens issued to the console's public client are accepted.
      expect(script).toContain('OIDC_AUTHORIZED_PARTIES: console');
      expect(script).not.toContain('KEYCLOAK_');
      expect(script).not.toContain('SAML_');
      expect(script).toContain(
        '"config":{"type":"oidc","issuer":"https://idp.example.com/realms/r","clientId":"console"}',
      );
    });

    it('emits SAML env with derived SP URLs, a single-line certificate and a saml console config', () => {
      const config = buildProvisioningConfigFromRequest(
        {
          authenticationMethod: 'saml',
          saml: {
            idpSsoUrl: 'https://idp.example.com/sso',
            idpCert: '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIU\nAbCd+/eF==\n-----END CERTIFICATE-----\n',
            idpIssuer: 'https://idp.example.com',
          },
        },
        'host1',
        'example.com',
      );
      const script = decode(buildBillingProvisioningScript(config));

      expect(script).toContain('AUTHENTICATION_METHOD: saml');
      expect(script).toContain("SAML_IDP_SSO_URL: 'https://idp.example.com/sso'");
      expect(script).toContain("SAML_IDP_CERT: 'MIIBszCCAVmgAwIBAgIUAbCd+/eF=='");
      expect(script).toContain("SAML_IDP_ISSUER: 'https://idp.example.com'");
      expect(script).toContain("SAML_SP_ENTITY_ID: 'https://host1.example.com'");
      expect(script).toContain("SAML_SP_ACS_URL: 'https://host1.example.com/api/auth/saml/acs'");
      expect(script).toContain("SAML_FRONTEND_CALLBACK_URL: 'https://host1.example.com/login/saml/callback'");
      expect(script).not.toContain('BEGIN CERTIFICATE');
      expect(script).not.toContain('OIDC_');
      expect(script).toContain('"config":{"type":"saml"}');
    });

    it('rejects SAML without the IdP entity id (the backend would not start in production)', () => {
      expect(() =>
        buildProvisioningConfigFromRequest(
          { authenticationMethod: 'saml', saml: { idpSsoUrl: 'https://idp.example.com/sso', idpCert: 'QUJD' } },
          'host1',
          'example.com',
        ),
      ).toThrow(/saml.idpIssuer/);
    });

    it('rejects the removed keycloak method instead of provisioning a password console', () => {
      expect(() =>
        buildProvisioningConfigFromRequest(
          { authenticationMethod: 'keycloak', keycloak: { realm: 'r' } },
          'host1',
          'example.com',
        ),
      ).toThrow(/no longer supported/);
    });
  });
});
