import { quoteYamlScalar, SSHD_HARDENING_DROP_IN_PATH } from '@forepath/decabill/backend/util-contributor-host';

import type { AgentManagerProvisioningConfig } from '../types/agent-manager.types';

import { buildAgentManagerScriptFromRequest } from './agent-manager-config.utils';
import { buildAgentManagerProvisioningScript } from './agent-manager-script.utils';

describe('agent-manager-script.utils', () => {
  describe('buildAgentManagerProvisioningScript', () => {
    it('produces nginx config with api location and agent-manager', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      // Container isolation: optional gVisor runtime installed right after Docker (never fatal).
      // sshd hardening drop-in is written and validated before sshd restarts (overrides image drop-ins).
      expect(script).toContain(`cat > ${SSHD_HARDENING_DROP_IN_PATH} <<'SSHD_HARDENING_EOF'`);
      expect(script).toContain('PasswordAuthentication no\nKbdInteractiveAuthentication no\nSSHD_HARDENING_EOF');
      expect(script.indexOf('sshd -t')).toBeLessThan(script.indexOf('systemctl restart ssh'));
      expect(script.indexOf(SSHD_HARDENING_DROP_IN_PATH)).toBeLessThan(script.indexOf('sshd -t'));

      expect(script).toContain('if ( agenstra_prepare_gvisor ); then');
      expect(script.indexOf('agenstra_prepare_gvisor')).toBeGreaterThan(script.indexOf('get-docker.sh'));

      expect(script).toContain('location /');
      expect(script).toContain('location /socket/');
      expect(script).toContain('location /socket.io/');
      expect(script).toContain('agent-manager-api');
      expect(script).toContain("WEBSOCKET_NAMESPACE: 'socket/agents'");
      expect(script).not.toContain('WEBSOCKET_PORT');
    });

    it('returns base64-encoded script containing agent-manager and docker compose', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);

      expect(Buffer.from(b64, 'base64').toString('utf-8')).toBeTruthy();
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('agent-manager');
      expect(script).toContain('docker compose up -d');
      expect(script).toContain('backend-agent-manager');
      expect(script).toContain('postgres:16-alpine');
      expect(script).toContain('nginx:alpine');
      expect(script).toContain('AUTHENTICATION_METHOD');
      expect(script).not.toContain('DISABLE_SIGNUP');
      expect(script).not.toContain('HETZNER_API_TOKEN');
      expect(script).toContain('JWT_SECRET: jwt');
    });

    it('configures certbot webroot, letsencrypt paths and renewal for fqdn', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'my-instance', fqdn: 'my-instance.example.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          authentication: { authenticationMethod: 'api-key' },
          encryption: { encryptionKey: 'k', jwtSecret: 's' },
          smtp: { host: 'm', port: 1025, user: '', password: '', from: 'n@l' },
          cors: { origin: '' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('certbot certonly --webroot');
      expect(script).toContain('/opt/certbot');
      expect(script).toContain('/.well-known/acme-challenge/');
      expect(script).toContain('/etc/letsencrypt/live/my-instance.example.com/fullchain.pem');
      expect(script).toContain('/etc/letsencrypt/live/my-instance.example.com/privkey.pem');
      expect(script).toContain('/usr/local/bin/certbot renew -q --deploy-hook');
      expect(script).toContain('docker exec agent-manager-nginx nginx -s reload');
      expect(script).toContain('systemctl enable --now agent-manager-certbot.timer');
      expect(script).toContain('subjectAltName=DNS:my-instance.example.com');
      expect(script).toContain('CN=my-instance.example.com');
    });

    it('emits OFFLINE OIDC env pinned to the controller client, without the client secret', () => {
      const config = buildAgentManagerScriptFromRequest(
        {
          authenticationMethod: 'oidc',
          oidc: { issuer: 'https://idp.example.com/realms/r', clientId: 'controller-client', clientSecret: 'sec' },
        },
        'host1',
      );
      const script = Buffer.from(buildAgentManagerProvisioningScript(config), 'base64').toString('utf-8');

      expect(script).toContain('AUTHENTICATION_METHOD: oidc');
      expect(script).toContain("OIDC_ISSUER: 'https://idp.example.com/realms/r'");
      expect(script).toContain('OIDC_TOKEN_VALIDATION: OFFLINE');
      expect(script).toContain('OIDC_AUTHORIZED_PARTIES: controller-client');
      expect(script).not.toContain('OIDC_CLIENT_SECRET');
      expect(script).not.toContain('OIDC_CLIENT_ID');
      expect(script).not.toContain('OIDC_AUDIENCE');
      expect(script).not.toContain('KEYCLOAK_');
      expect(script).not.toContain('SAML_');
    });

    it('omits OIDC env in api-key mode', () => {
      const config = buildAgentManagerScriptFromRequest(
        { authenticationMethod: 'api-key', staticApiKey: 'k', oidc: { issuer: 'https://idp', clientId: 'c' } },
        'host1',
      );
      const script = Buffer.from(buildAgentManagerProvisioningScript(config), 'base64').toString('utf-8');

      expect(script).toContain('AUTHENTICATION_METHOD: api-key');
      expect(script).not.toContain('OIDC_');
    });

    it('rejects OIDC values that could inject YAML / heredoc / nginx content', () => {
      for (const oidc of [
        { issuer: 'https://idp\nEOF\nrm -rf /', clientId: 'c', clientSecret: 's' },
        { issuer: 'https://idp.example.com', clientId: 'c\n      EVIL: 1', clientSecret: 's' },
        { issuer: "https://idp.example.com/'; return 302 x; '", clientId: 'c', clientSecret: 's' },
        { issuer: 'https://idp.example.com/$host', clientId: 'c', clientSecret: 's' },
        { issuer: 'file:///etc/passwd', clientId: 'c', clientSecret: 's' },
      ]) {
        expect(() => buildAgentManagerScriptFromRequest({ authenticationMethod: 'oidc', oidc }, 'host1')).toThrow(
          /oidc\./,
        );
      }
    });

    it('rejects OIDC without client id or audience (the manager would not start in production)', () => {
      expect(() =>
        buildAgentManagerScriptFromRequest(
          { authenticationMethod: 'oidc', oidc: { issuer: 'https://idp.example.com' } },
          'host1',
        ),
      ).toThrow(/oidc.audience/);
    });

    it('includes GIT_* env vars in backend container when config.backend.git is set', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
          git: {
            repositoryUrl: 'https://github.com/org/repo.git',
            username: 'gituser',
            token: 'secret',
            commitAuthorName: 'Agent',
            commitAuthorEmail: 'agent@example.com',
          },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain("GIT_REPOSITORY_URL: 'https://github.com/org/repo.git'");
      expect(script).toContain('GIT_USERNAME: gituser');
      expect(script).toContain('GIT_TOKEN: secret');
      expect(script).toContain('GIT_COMMIT_AUTHOR_NAME: Agent');
      expect(script).toContain("GIT_COMMIT_AUTHOR_EMAIL: 'agent@example.com'");
    });

    it('emits only GIT_REPOSITORY_SETUP_MODE when git setupMode is empty', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
          git: { setupMode: 'empty' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('GIT_REPOSITORY_SETUP_MODE: empty');
      expect(script).not.toContain('GIT_REPOSITORY_URL');
      expect(script).not.toContain('GIT_USERNAME');
      expect(script).not.toContain('GIT_TOKEN');
    });

    it('omits GIT_* env vars when config.backend.git is absent', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).not.toContain('GIT_REPOSITORY_URL');
      expect(script).not.toContain('GIT_USERNAME');
    });

    it('attaches agent workers to the manager network and enables the agent context MCP', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'ctx-host');

      config.backend.port = 3010;
      const script = Buffer.from(buildAgentManagerProvisioningScript(config), 'base64').toString('utf-8');

      expect(script).toContain('AGENT_DOCKER_NETWORK: agent-manager-network');
      expect(script).toMatch(/AGENT_CONTEXT_MCP_MANAGER_URL: '?http:\/\/agent-manager-api:3010\/api'?/);
      // The random secret is quoted when it starts with a YAML-significant character (e.g. `-`, `_`).
      expect(script).toContain(
        `AGENT_CONTEXT_TOKEN_SECRET: ${quoteYamlScalar(config.backend.encryption.contextTokenSecret as string)}`,
      );
      // The compose network the workers join is the named bridge the manager itself is attached to.
      expect(script).toContain('name: agent-manager-network');
    });

    it('quotes a context token secret that starts with a YAML-significant character', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'ctx-host');

      config.backend.encryption.contextTokenSecret = '-starts_with_dash';
      const script = Buffer.from(buildAgentManagerProvisioningScript(config), 'base64').toString('utf-8');

      expect(script).toContain("AGENT_CONTEXT_TOKEN_SECRET: '-starts_with_dash'");
    });

    it('omits the dedicated context token secret when not configured (manager falls back to ENCRYPTION_KEY)', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'ctx-host');

      delete config.backend.encryption.contextTokenSecret;
      const script = Buffer.from(buildAgentManagerProvisioningScript(config), 'base64').toString('utf-8');

      expect(script).not.toContain('AGENT_CONTEXT_TOKEN_SECRET');
      expect(script).toContain('AGENT_DOCKER_NETWORK: agent-manager-network');
    });

    it('includes ssh.publicKey in authorized_keys in the script when set', () => {
      const key = 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ user@host';
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: key },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('/root/.ssh/authorized_keys');
      expect(script).toContain(key);
    });

    it('configures OpenSSH server with sshd_config and restarts service', () => {
      const config: AgentManagerProvisioningConfig = {
        ssh: { publicKey: '' },
        host: { hostname: 'test', fqdn: 'test.spirde.com' },
        proxy: { httpPort: 80, httpsPort: 443 },
        backend: {
          host: '0.0.0.0',
          port: 3000,
          nodeEnv: 'production',
          database: {
            host: 'postgres',
            port: 5432,
            username: 'postgres',
            password: 'postgres',
            database: 'postgres',
          },
          authentication: { authenticationMethod: 'api-key', staticApiKey: 'key' },
          encryption: { encryptionKey: 'enc', jwtSecret: 'jwt' },
          smtp: { host: 'mailhog', port: 1025, user: '', password: '', from: 'noreply@localhost' },
          cors: { origin: 'https://test.spirde.com' },
        },
      };
      const b64 = buildAgentManagerProvisioningScript(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('/etc/ssh/sshd_config');
      expect(script).toContain('PermitRootLogin yes');
      expect(script).toContain('PasswordAuthentication no');
      expect(script).toContain('Configuring SSH access');
      expect(script).toContain('systemctl restart ssh');
    });
  });

  describe('user data size', () => {
    it('keeps the agent manager user data within the Hetzner limit without compression, with room to spare', () => {
      const config = buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'size-host');
      const script = Buffer.from(buildAgentManagerProvisioningScript(config), 'base64').toString('utf-8');

      expect(Buffer.byteLength(script, 'utf-8')).toBeLessThan(32 * 1024 - 3 * 1024);
    });
  });
});
