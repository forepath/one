import { spawnSync } from 'child_process';

import { buildGvisorHostScript } from '@forepath/shared/backend/util-container-runtime';

import { quoteYamlScalar } from '../../utils/cloud-init/env.utils';
import { SSHD_HARDENING_DROP_IN_PATH } from '../../utils/cloud-init/ssh-hardening.utils';

import {
  buildAgentManagerCloudInitConfigFromRequest,
  buildAgentManagerCloudInitUserData,
  buildAgentManagerUpdateCommand,
  AgentManagerCloudInitConfig,
} from './agent-manager.utils';

describe('agent-manager.utils', () => {
  describe('buildAgentManagerCloudInitConfigFromRequest', () => {
    it('sets host.fqdn and defaults cors.origin to *', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest(
        { authenticationMethod: 'api-key' },
        'awesome-armadillo-abc12',
        'spirde.com',
      );

      expect(config.host.hostname).toBe('awesome-armadillo-abc12');
      expect(config.host.fqdn).toBe('awesome-armadillo-abc12.spirde.com');
      expect(config.backend.cors.origin).toBe('*');
    });

    it('defaults baseDomain to spirde.com when not provided', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'foo');

      expect(config.host.fqdn).toBe('foo.spirde.com');
    });

    it('coerces authenticationMethod users to api-key', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'users' }, 'host1');

      expect(config.backend.authentication.authenticationMethod).toBe('api-key');
    });

    it('keeps authenticationMethod api-key and oidc', () => {
      const configApiKey = buildAgentManagerCloudInitConfigFromRequest(
        { authenticationMethod: 'api-key', staticApiKey: 'key123' },
        'host1',
      );

      expect(configApiKey.backend.authentication.authenticationMethod).toBe('api-key');
      expect(configApiKey.backend.authentication.staticApiKey).toBe('key123');

      const configOidc = buildAgentManagerCloudInitConfigFromRequest(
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
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: method }, 'host1');

      expect(config.backend.authentication.authenticationMethod).toBe('api-key');
    });

    it('does not include provisioning or disableSignup in config shape', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest(
        { authenticationMethod: 'api-key', hetznerApiToken: 'ignored', disableSignup: true },
        'host1',
      );

      expect(config.backend).toBeDefined();
      expect((config.backend as Record<string, unknown>).provisioning).toBeUndefined();
      expect((config.backend.authentication as Record<string, unknown>).disableSignup).toBeUndefined();
    });

    it('generates random encryptionKey and jwtSecret', () => {
      const config1 = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'host1');
      const config2 = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'host2');

      expect(config1.backend.encryption.contextTokenSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(config1.backend.encryption.contextTokenSecret).not.toBe(config2.backend.encryption.contextTokenSecret);
      expect(config1.backend.encryption.encryptionKey).toBeTruthy();
      expect(config1.backend.encryption.jwtSecret).toBeTruthy();
      expect(config1.backend.encryption.encryptionKey).not.toBe(config2.backend.encryption.encryptionKey);
      expect(config1.backend.encryption.jwtSecret).not.toBe(config2.backend.encryption.jwtSecret);
    });

    it('includes git config when request has git', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest(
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
      const config = buildAgentManagerCloudInitConfigFromRequest(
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
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'host1');

      expect(config.backend.git).toBeUndefined();
    });

    it('sets ssh.publicKey from effectiveConfig.sshPublicKey when provided', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest(
        { authenticationMethod: 'api-key', sshPublicKey: 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ user@host' },
        'host1',
      );

      expect(config.ssh.publicKey).toBe('ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ user@host');
    });

    it('defaults ssh.publicKey to empty string when not provided', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'host1');

      expect(config.ssh.publicKey).toBe('');
    });
  });

  describe('buildAgentManagerCloudInitUserData', () => {
    it('produces nginx config with api location and agent-manager', () => {
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      // Container isolation: optional gVisor runtime installed right after Docker (never fatal).
      // sshd hardening drop-in is written and validated before sshd restarts (overrides image drop-ins).
      expect(script).toContain(`cat > ${SSHD_HARDENING_DROP_IN_PATH} <<'SSHD_HARDENING_EOF'`);
      expect(script).toContain('PasswordAuthentication no\nKbdInteractiveAuthentication no\nSSHD_HARDENING_EOF');
      expect(script.indexOf('sshd -t')).toBeLessThan(script.indexOf('service ssh restart'));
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
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);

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
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('certbot certonly --webroot');
      expect(script).toContain('/opt/certbot');
      expect(script).toContain('/.well-known/acme-challenge/');
      expect(script).toContain('/etc/letsencrypt/live/my-instance.example.com/fullchain.pem');
      expect(script).toContain('/etc/letsencrypt/live/my-instance.example.com/privkey.pem');
      expect(script).toContain("certbot renew -q --deploy-hook 'docker exec agent-manager-nginx nginx -s reload'");
      expect(script).toContain('subjectAltName=DNS:my-instance.example.com');
      expect(script).toContain('CN=my-instance.example.com');
    });

    it('emits OFFLINE OIDC env pinned to the controller client, without the client secret', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest(
        {
          authenticationMethod: 'oidc',
          oidc: { issuer: 'https://idp.example.com/realms/r', clientId: 'controller-client', clientSecret: 'sec' },
        },
        'host1',
      );
      const script = Buffer.from(buildAgentManagerCloudInitUserData(config), 'base64').toString('utf-8');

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
      const config = buildAgentManagerCloudInitConfigFromRequest(
        { authenticationMethod: 'api-key', staticApiKey: 'k', oidc: { issuer: 'https://idp', clientId: 'c' } },
        'host1',
      );
      const script = Buffer.from(buildAgentManagerCloudInitUserData(config), 'base64').toString('utf-8');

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
        expect(() =>
          buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'oidc', oidc }, 'host1'),
        ).toThrow(/oidc\./);
      }
    });

    it('rejects OIDC without client id or audience (the manager would not start in production)', () => {
      expect(() =>
        buildAgentManagerCloudInitConfigFromRequest(
          { authenticationMethod: 'oidc', oidc: { issuer: 'https://idp.example.com' } },
          'host1',
        ),
      ).toThrow(/oidc.audience/);
    });

    it('includes GIT_* env vars in backend container when config.backend.git is set', () => {
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain("GIT_REPOSITORY_URL: 'https://github.com/org/repo.git'");
      expect(script).toContain('GIT_USERNAME: gituser');
      expect(script).toContain('GIT_TOKEN: secret');
      expect(script).toContain('GIT_COMMIT_AUTHOR_NAME: Agent');
      expect(script).toContain("GIT_COMMIT_AUTHOR_EMAIL: 'agent@example.com'");
    });

    it('emits only GIT_REPOSITORY_SETUP_MODE when git setupMode is empty', () => {
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('GIT_REPOSITORY_SETUP_MODE: empty');
      expect(script).not.toContain('GIT_REPOSITORY_URL');
      expect(script).not.toContain('GIT_USERNAME');
      expect(script).not.toContain('GIT_TOKEN');
    });

    it('omits GIT_* env vars when config.backend.git is absent', () => {
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).not.toContain('GIT_REPOSITORY_URL');
      expect(script).not.toContain('GIT_USERNAME');
    });

    it('attaches agent workers to the manager network and enables the agent context MCP', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'ctx-host');

      config.backend.port = 3010;
      const script = Buffer.from(buildAgentManagerCloudInitUserData(config), 'base64').toString('utf-8');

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
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'ctx-host');

      config.backend.encryption.contextTokenSecret = '-starts_with_dash';
      const script = Buffer.from(buildAgentManagerCloudInitUserData(config), 'base64').toString('utf-8');

      expect(script).toContain("AGENT_CONTEXT_TOKEN_SECRET: '-starts_with_dash'");
    });

    it('omits the dedicated context token secret when not configured (manager falls back to ENCRYPTION_KEY)', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'ctx-host');

      delete config.backend.encryption.contextTokenSecret;
      const script = Buffer.from(buildAgentManagerCloudInitUserData(config), 'base64').toString('utf-8');

      expect(script).not.toContain('AGENT_CONTEXT_TOKEN_SECRET');
      expect(script).toContain('AGENT_DOCKER_NETWORK: agent-manager-network');
    });

    it('includes ssh.publicKey in authorized_keys in the script when set', () => {
      const key = 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ user@host';
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('/root/.ssh/authorized_keys');
      expect(script).toContain(key);
    });

    it('configures OpenSSH server with sshd_config and restarts service', () => {
      const config: AgentManagerCloudInitConfig = {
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
      const b64 = buildAgentManagerCloudInitUserData(config);
      const script = Buffer.from(b64, 'base64').toString('utf-8');

      expect(script).toContain('/etc/ssh/sshd_config');
      expect(script).toContain('PermitRootLogin yes');
      expect(script).toContain('PasswordAuthentication no');
      expect(script).toContain('Configuring SSH server');
      expect(script).toContain('service ssh restart');
    });
  });

  describe('buildAgentManagerUpdateCommand', () => {
    it('returns a command that logs to agent-manager-update.log and runs docker compose up -d --pull=always', () => {
      const cmd = buildAgentManagerUpdateCommand();

      expect(cmd).toContain('/var/log/agent-manager-update.log');
      expect(cmd).toContain('cd /opt/agent-manager');
      expect(cmd).toContain('docker compose up -d --pull=always');
      expect(cmd).toContain('ERROR: Update failed');
    });

    it('refreshes the container isolation runtimes with the current host script before pulling', () => {
      const cmd = buildAgentManagerUpdateCommand();
      const encoded = /printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d/.exec(cmd)?.[1] ?? '';

      expect(Buffer.from(encoded, 'base64').toString('utf-8')).toBe(buildGvisorHostScript());
      expect(cmd).toContain('/opt/agent-manager/agenstra-gvisor.sh install --json');
      expect(cmd.indexOf('agenstra-gvisor.sh install')).toBeLessThan(cmd.indexOf('docker compose up -d --pull=always'));
      // Never fails the update: the previous runtimes stay and the manager probes what it can run.
      expect(cmd).toContain('WARNING: Container isolation refresh failed; keeping the previous runtimes');
    });

    it('fails when docker compose fails (the exit status is not masked by tee)', () => {
      // Stub cd / docker / tee so the command runs in a sandbox: compose fails with exit code 3.
      const harness = `cd() { command cd /tmp; }; tee() { cat; }; docker() { [ "$1" = compose ] && { echo compose-failed; return 3; }; return 0; }; ${buildAgentManagerUpdateCommand()}`;

      for (const shell of ['bash', 'sh']) {
        const result = spawnSync(shell, ['-c', harness], { encoding: 'utf-8' });

        expect(result.status).toBe(1);
        expect(result.stdout).toContain('ERROR: Update failed');
        expect(result.stdout).not.toContain('Update completed');
      }
    });

    it('is valid bash', () => {
      expect(spawnSync('bash', ['-n'], { input: buildAgentManagerUpdateCommand(), encoding: 'utf-8' }).status).toBe(0);
    });
  });

  describe('user data size', () => {
    it('keeps the agent manager user data within the Hetzner Cloud limit with room to spare (submitted as plain text)', () => {
      const config = buildAgentManagerCloudInitConfigFromRequest({ authenticationMethod: 'api-key' }, 'size-host');
      const script = Buffer.from(buildAgentManagerCloudInitUserData(config), 'base64').toString('utf-8');

      expect(Buffer.byteLength(script, 'utf-8')).toBeLessThan(32 * 1024 - 4 * 1024);
    });
  });
});
