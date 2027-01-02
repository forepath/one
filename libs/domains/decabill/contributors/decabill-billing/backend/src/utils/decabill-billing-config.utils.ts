import { randomBytes } from 'crypto';

import {
  assertConsoleOidcConfig,
  assertConsoleSamlConfig,
  readProvisionedOidcConfig,
  readProvisionedSamlConfig,
  resolveConsoleAuthenticationMethod,
} from '@forepath/decabill/backend/util-contributor-host';

import type { DecabillBillingProvisioningConfig } from '../types/decabill-billing.types';

/**
 * Builds Decabill billing stack script from plan defaults + requestedConfig.
 * Generates random encryptionKey, jwtSecret, and fileSigningSecret.
 */
export function buildDecabillBillingScriptFromRequest(
  effectiveConfig: Record<string, unknown>,
  hostname: string,
  baseDomain = 'spirde.com',
): DecabillBillingProvisioningConfig {
  const encryptionKey = randomBytes(32).toString('base64');
  const jwtSecret = randomBytes(32).toString('hex');
  const fileSigningSecret = randomBytes(32).toString('hex');
  const databasePassword = randomBytes(24).toString('base64url');
  const fqdn = `${hostname}.${baseDomain}`;
  const smtp = effectiveConfig.smtp as Record<string, unknown> | undefined;
  const oidc = readProvisionedOidcConfig(effectiveConfig.oidc);
  const saml = readProvisionedSamlConfig(effectiveConfig.saml);
  const consoleAuthMethod = resolveConsoleAuthenticationMethod(effectiveConfig.authenticationMethod ?? 'users');

  assertConsoleOidcConfig(consoleAuthMethod, oidc);
  assertConsoleSamlConfig(consoleAuthMethod, saml);
  const billingFrontendUrl = `https://${fqdn}`;

  return {
    ssh: {
      publicKey: (effectiveConfig.sshPublicKey as string) ?? '',
    },
    host: { hostname, fqdn },
    proxy: {
      httpPort: 80,
      httpsPort: 443,
    },
    frontend: {
      host: '0.0.0.0',
      port: 4202,
      nodeEnv: 'production',
      defaultLocale: 'en',
    },
    backend: {
      host: '0.0.0.0',
      port: 3200,
      websocketNamespace: 'socket/billing',
      nodeEnv: 'production',
      defaultLocale: 'en',
      database: {
        host: 'postgres',
        port: 5432,
        username: 'postgres',
        password: databasePassword,
        database: 'postgres',
      },
      authentication: {
        authenticationMethod: resolveConsoleAuthenticationMethod(effectiveConfig.authenticationMethod ?? 'users'),
        disableSignup: (effectiveConfig.disableSignup as boolean) ?? false,
        disableForceLogin2fa: (effectiveConfig.disableForceLogin2fa as boolean) ?? false,
        staticApiKey: (effectiveConfig.staticApiKey as string) ?? '',
        ...(oidc && { oidc }),
        ...(saml && { saml }),
      },
      encryption: { encryptionKey, jwtSecret, fileSigningSecret },
      smtp: {
        host: (smtp?.host as string) ?? 'mailhog',
        port: (smtp?.port as number) ?? 1025,
        user: (smtp?.user as string) ?? '',
        password: (smtp?.password as string) ?? '',
        from: (smtp?.from as string) ?? 'noreply@localhost',
      },
      cors: { origin: billingFrontendUrl },
      rateLimit: { enabled: true, ttl: 60, limit: 100 },
      provisioning: {
        hetznerApiToken: (effectiveConfig.hetznerApiToken as string) ?? '',
        digitaloceanApiToken: (effectiveConfig.digitaloceanApiToken as string) ?? '',
      },
      billingFrontendUrl,
    },
  };
}
