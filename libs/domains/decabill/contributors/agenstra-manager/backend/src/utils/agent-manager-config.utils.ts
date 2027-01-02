import { randomBytes } from 'crypto';

import {
  assertManagerOidcConfig,
  readProvisionedOidcConfig,
  resolveManagerAuthenticationMethod,
} from '@forepath/decabill/backend/util-contributor-host';

import type { AgentManagerProvisioningConfig } from '../types/agent-manager.types';

/**
 * Builds AgentManagerProvisioningConfig from effectiveConfig (plan defaults + requestedConfig) and hostname.
 * Generates random encryptionKey and jwtSecret. Manager supports only 'api-key' and 'oidc': any other
 * authenticationMethod (e.g. 'users', 'saml') is coerced to 'api-key'.
 * Does not read disableSignup or provisioning tokens (hetznerApiToken, digitaloceanApiToken).
 *
 * @param baseDomain - Base domain for FQDN (e.g. spirde.com). Defaults to spirde.com.
 */
export function buildAgentManagerScriptFromRequest(
  effectiveConfig: Record<string, unknown>,
  hostname: string,
  baseDomain = 'spirde.com',
): AgentManagerProvisioningConfig {
  const encryptionKey = randomBytes(32).toString('base64');
  const jwtSecret = randomBytes(32).toString('hex');
  const contextTokenSecret = randomBytes(32).toString('base64url');
  const fqdn = `${hostname}.${baseDomain}`;
  const smtp = effectiveConfig.smtp as Record<string, unknown> | undefined;
  const oidc = readProvisionedOidcConfig(effectiveConfig.oidc);
  const git = effectiveConfig.git as Record<string, unknown> | undefined;
  const authMethod = resolveManagerAuthenticationMethod(effectiveConfig.authenticationMethod);

  assertManagerOidcConfig(authMethod, oidc);

  return {
    ssh: {
      publicKey: (effectiveConfig.sshPublicKey as string) ?? '',
    },
    host: { hostname, fqdn },
    proxy: {
      httpPort: 80,
      httpsPort: 443,
    },
    backend: {
      host: '0.0.0.0',
      port: 3000,
      websocketNamespace: 'socket/agents',
      nodeEnv: 'production',
      database: {
        host: 'postgres',
        port: 5432,
        username: 'postgres',
        password: 'postgres',
        database: 'postgres',
      },
      authentication: {
        authenticationMethod: authMethod,
        staticApiKey: (effectiveConfig.staticApiKey as string) ?? '',
        ...(oidc && { oidc }),
      },
      encryption: { encryptionKey, jwtSecret, contextTokenSecret },
      smtp: {
        host: (smtp?.host as string) ?? 'mailhog',
        port: (smtp?.port as number) ?? 1025,
        user: (smtp?.user as string) ?? '',
        password: (smtp?.password as string) ?? '',
        from: (smtp?.from as string) ?? 'noreply@localhost',
      },
      // Open by default; restrict via CORS_ORIGIN on the provisioned host (compose/env) if needed.
      cors: { origin: '*' },
      ...(git !== undefined && {
        git: {
          setupMode: (git.setupMode as string) === 'empty' ? 'empty' : 'clone',
          repositoryUrl: (git.repositoryUrl as string) ?? '',
          username: (git.username as string) ?? '',
          token: (git.token as string) ?? '',
          password: (git.password as string) ?? '',
          privateKey: (git.privateKey as string) ?? '',
          commitAuthorName: (git.commitAuthorName as string) ?? '',
          commitAuthorEmail: (git.commitAuthorEmail as string) ?? '',
        },
      }),
    },
  };
}

/** The manager has no user accounts: `users` (the console default) becomes `api-key`. */
export function prepareAgenstraManagerOrderConfig(effectiveConfig: Record<string, unknown>): void {
  if (effectiveConfig['authenticationMethod'] === 'users') {
    effectiveConfig['authenticationMethod'] = 'api-key';
  }
}
