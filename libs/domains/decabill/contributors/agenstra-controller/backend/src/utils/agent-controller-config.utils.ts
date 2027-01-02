import { randomBytes } from 'crypto';

import {
  assertConsoleOidcConfig,
  assertConsoleSamlConfig,
  readProvisionedOidcConfig,
  readProvisionedSamlConfig,
  resolveConsoleAuthenticationMethod,
} from '@forepath/decabill/backend/util-contributor-host';
import { parseAllowedHosts } from '@forepath/shared/shared/util-network-address';

import type { AgentControllerProvisioningConfig } from '../types/agent-controller.types';

/**
 * Client-endpoint hostname allowlist for billing-provisioned agent-controller:
 * default `*`; when **`requestedConfig`** lists explicit hosts, merge instance FQDN first (deduped).
 * Literal `*` in the explicit list yields allow-all.
 */
export function buildMergedClientEndpointAllowedHosts(provisionedFqdn: string, explicitRaw?: string): string {
  const fq = provisionedFqdn.trim().toLowerCase();

  if (!explicitRaw?.trim()) {
    return '*';
  }

  const parsed = parseAllowedHosts(explicitRaw);

  if (parsed.includes('*')) {
    return '*';
  }

  const ordered = [fq, ...parsed.filter((h) => h !== fq)];
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const h of ordered) {
    if (!seen.has(h)) {
      seen.add(h);
      unique.push(h);
    }
  }

  return unique.join(',');
}

function resolveClientEndpointProvisioningOptions(
  effectiveConfig: Record<string, unknown>,
  provisionedFqdn: string,
): {
  allowedHosts: string;
  allowInsecureHttp: boolean;
  tlsRejectUnauthorized: boolean;
} {
  const sec = effectiveConfig.security as Record<string, unknown> | undefined;
  const fromSec =
    typeof sec?.clientEndpointAllowedHosts === 'string' ? (sec.clientEndpointAllowedHosts as string).trim() : '';
  const fromTop =
    typeof effectiveConfig.clientEndpointAllowedHosts === 'string'
      ? (effectiveConfig.clientEndpointAllowedHosts as string).trim()
      : '';
  const explicitRaw = fromSec !== '' ? fromSec : fromTop !== '' ? fromTop : undefined;
  const allowedHosts = buildMergedClientEndpointAllowedHosts(provisionedFqdn, explicitRaw);

  return {
    allowedHosts,
    allowInsecureHttp: Boolean(sec?.clientEndpointAllowInsecureHttp),
    tlsRejectUnauthorized: sec?.clientEndpointTlsRejectUnauthorized !== false,
  };
}

/**
 * Builds a full Script from effectiveConfig (plan defaults + requestedConfig) and hostname.
 * Generates random encryptionKey and jwtSecret. SMTP and auth options come from effectiveConfig with defaults.
 * @param baseDomain - Base domain for FQDN (e.g. spirde.com). Defaults to spirde.com.
 */
export function buildAgentControllerScriptFromRequest(
  effectiveConfig: Record<string, unknown>,
  hostname: string,
  baseDomain = 'spirde.com',
): AgentControllerProvisioningConfig {
  const encryptionKey = randomBytes(32).toString('base64');
  const jwtSecret = randomBytes(32).toString('hex');
  const mcpOAuthCallbackSecret = randomBytes(32).toString('hex');
  const fqdn = `${hostname}.${baseDomain}`;
  const backendPort = 3100;
  const smtp = effectiveConfig.smtp as Record<string, unknown> | undefined;
  const oidc = readProvisionedOidcConfig(effectiveConfig.oidc);
  const saml = readProvisionedSamlConfig(effectiveConfig.saml);
  const consoleAuthMethod = resolveConsoleAuthenticationMethod(effectiveConfig.authenticationMethod ?? 'users');

  assertConsoleOidcConfig(consoleAuthMethod, oidc);
  assertConsoleSamlConfig(consoleAuthMethod, saml);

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
      port: 4100,
      nodeEnv: 'production',
      defaultLocale: 'en',
    },
    backend: {
      host: '0.0.0.0',
      port: backendPort,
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
        authenticationMethod: resolveConsoleAuthenticationMethod(effectiveConfig.authenticationMethod ?? 'users'),
        disableSignup: (effectiveConfig.disableSignup as boolean) ?? false,
        disableForceLogin2fa: (effectiveConfig.disableForceLogin2fa as boolean) ?? false,
        staticApiKey: (effectiveConfig.staticApiKey as string) ?? '',
        ...(oidc && { oidc }),
        ...(saml && { saml }),
      },
      encryption: { encryptionKey, jwtSecret },
      // Non-privileged published API port (OpenCode rejects privileged redirect ports).
      mcpOAuth: {
        publicBaseUrl: `http://${fqdn}:${backendPort}`,
        callbackSecret: mcpOAuthCallbackSecret,
      },
      smtp: {
        host: (smtp?.host as string) ?? 'mailhog',
        port: (smtp?.port as number) ?? 1025,
        user: (smtp?.user as string) ?? '',
        password: (smtp?.password as string) ?? '',
        from: (smtp?.from as string) ?? 'noreply@localhost',
      },
      cors: { origin: `https://${fqdn}` },
      rateLimit: { enabled: false, ttl: 60, limit: 100 },
      provisioning: {
        hetznerApiToken: (effectiveConfig.hetznerApiToken as string) ?? '',
        digitaloceanApiToken: (effectiveConfig.digitaloceanApiToken as string) ?? '',
      },
      clientEndpoint: resolveClientEndpointProvisioningOptions(effectiveConfig, fqdn),
    },
  };
}
