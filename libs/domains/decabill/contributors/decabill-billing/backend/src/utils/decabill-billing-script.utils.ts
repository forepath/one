import { randomBytes } from 'crypto';

import {
  buildCertbotBootstrapScript,
  buildComposeBridgeNetwork,
  buildComposeNamedVolumes,
  buildConsoleAuthenticationConfig,
  buildHostStackBaseScript,
  buildNginxComposeService,
  buildOidcEnvLines,
  buildOpenSearchBackendEnvLines,
  buildOpenSearchComposeService,
  buildOpenSearchHostSysctlScript,
  buildPostgresBackendEnvLines,
  buildPostgresComposeService,
  buildQueueRoleHealthcheck,
  buildSamlEnvLines,
  buildValkeyBackendEnvLines,
  buildValkeyComposeService,
  formatEnvLines as formatEnv,
  OPENSEARCH_COMPOSE_DEPENDS_ON,
  POSTGRES_COMPOSE_DEPENDS_ON,
  resolveConsoleAuthenticationMethod,
  VALKEY_COMPOSE_DEPENDS_ON,
} from '@forepath/decabill/backend/util-contributor-host';

import { DECABILL_BILLING_STACK_DIR } from '../constants/decabill-billing.constants';
import type { DecabillBillingProvisioningConfig } from '../types/decabill-billing.types';

import { buildDecabillBillingNginxConfig } from './decabill-billing-nginx.utils';

export function buildDecabillBillingProvisioningScript(
  config: DecabillBillingProvisioningConfig,
  letsEncryptEmail?: string,
): string {
  const heredocMarker = `DECABILL_${randomBytes(16).toString('hex')}`;
  const backendEnvBaseLines = [
    `HOST: ${config.backend?.host ?? '0.0.0.0'}`,
    `PORT: ${config.backend?.port ?? '3200'}`,
    `WEBSOCKET_NAMESPACE: ${config.backend?.websocketNamespace ?? 'socket/billing'}`,
    `NODE_ENV: ${config.backend?.nodeEnv ?? 'production'}`,
    ...buildPostgresBackendEnvLines(config.backend?.database),
    ...buildValkeyBackendEnvLines('decabill-billing'),
    ...buildOpenSearchBackendEnvLines('decabill'),
    `QUEUE_WORKER_CONCURRENCY: 5`,
    `QUEUE_BULL_BOARD_ENABLED: false`,
    `QUEUE_BULL_BOARD_PATH: /admin/queues`,
    `QUEUE_BULL_BOARD_USERNAME: admin`,
    `QUEUE_BULL_BOARD_PASSWORD: `,
    `AUTHENTICATION_METHOD: ${config.backend?.authentication?.authenticationMethod ?? 'api-key'}`,
    `STATIC_API_KEY: ${config.backend?.authentication?.staticApiKey ?? ''}`,
    ...buildOidcEnvLines(config.backend?.authentication?.authenticationMethod, config.backend?.authentication?.oidc),
    ...buildSamlEnvLines(
      config.backend?.authentication?.authenticationMethod,
      config.backend?.authentication?.saml,
      config.host?.fqdn ?? config.host?.hostname ?? 'localhost',
    ),
    `HETZNER_API_TOKEN: ${config.backend?.provisioning?.hetznerApiToken ?? ''}`,
    `DIGITALOCEAN_API_TOKEN: ${config.backend?.provisioning?.digitaloceanApiToken ?? ''}`,
    `DISABLE_SIGNUP: ${config.backend?.authentication?.disableSignup ?? 'false'}`,
    `DISABLE_FORCE_LOGIN_2FA: ${config.backend?.authentication?.disableForceLogin2fa ?? 'false'}`,
    `ENCRYPTION_KEY: ${config.backend?.encryption?.encryptionKey ?? ''}`,
    `JWT_SECRET: ${config.backend?.encryption?.jwtSecret ?? ''}`,
    `SMTP_HOST: ${config.backend?.smtp?.host ?? 'mailhog'}`,
    `SMTP_PORT: ${config.backend?.smtp?.port ?? '1025'}`,
    `SMTP_USER: ${config.backend?.smtp?.user ?? ''}`,
    `SMTP_PASSWORD: ${config.backend?.smtp?.password ?? ''}`,
    `EMAIL_FROM: ${config.backend?.smtp?.from ?? 'noreply@localhost'}`,
    `CORS_ORIGIN: ${config.backend?.cors?.origin ?? ''}`,
    `RATE_LIMIT_ENABLED: ${config.backend?.rateLimit?.enabled ?? 'true'}`,
    `RATE_LIMIT_TTL: ${config.backend?.rateLimit?.ttl ?? '60'}`,
    `RATE_LIMIT_LIMIT: ${config.backend?.rateLimit?.limit ?? '100'}`,
    `BILLING_FRONTEND_URL: ${config.backend?.billingFrontendUrl ?? ''}`,
    `BILLING_ISSUER_COUNTRY: DE`,
    `BILLING_TAX_RATE_STANDARD: 19`,
    `BILLING_TAX_RATE_REDUCED: 7`,
    `FILE_STORAGE_PROVIDER: local`,
    `FILE_STORAGE_ROOT: /data`,
    `FILE_STORAGE_LEGACY_MIGRATION_ENABLED: true`,
    `FILE_STORAGE_LAYOUT_MIGRATION_ENABLED: true`,
    `FILE_STORAGE_LAYOUT_DUAL_READ_ENABLED: true`,
    `BILLING_FILE_SIGNING_SECRET: ${config.backend?.encryption?.fileSigningSecret ?? ''}`,
    `BILLING_DATEV_EXPORT_ENABLED: false`,
    `TENANTS_ALLOW_DEFAULT: true`,
    `DNS_BASE_DOMAIN: ${config.host?.fqdn?.split('.').slice(1).join('.') || 'spirde.com'}`,
  ];
  const backendApiEnv = formatEnv([...backendEnvBaseLines, `QUEUE_ROLE: api`]);
  const backendWorkerEnv = formatEnv([...backendEnvBaseLines, `QUEUE_ROLE: worker`]);
  const backendSchedulerEnv = formatEnv([...backendEnvBaseLines, `QUEUE_ROLE: scheduler`]);
  const frontendEnv = formatEnv([
    `HOST: ${config.frontend?.host ?? '0.0.0.0'}`,
    `PORT: ${config.frontend?.port ?? '4202'}`,
    `NODE_ENV: ${config.frontend?.nodeEnv ?? 'production'}`,
    `DEFAULT_LOCALE: ${config.frontend?.defaultLocale ?? 'en'}`,
    `CONFIG_ALLOWED_HOSTS: ${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}`,
    `CSP_ENFORCE: ${config.frontend?.cspEnforce ?? 'true'}`,
  ]);
  const authMethod = resolveConsoleAuthenticationMethod(config.backend?.authentication?.authenticationMethod);
  const provisionHost = config.host?.fqdn ?? config.host?.hostname ?? 'localhost';
  const provisionHttpsPort = config.proxy?.httpsPort ?? '443';
  const provisionWebsocketNamespace = config.backend?.websocketNamespace ?? 'socket/billing';
  /** Runtime `/config` overlay for billing-console (`billing` section; deep-merged onto baked env). */
  const frontendConfig = {
    application: {
      production: true,
    },
    billing: {
      tenantId: 'default',
      urls: {
        restApi: `https://${provisionHost}:${provisionHttpsPort}/api`,
        websocket: `https://${provisionHost}/${provisionWebsocketNamespace}`,
      },
    },
    authentication: {
      config: buildConsoleAuthenticationConfig(authMethod, {
        oidc: config.backend?.authentication?.oidc,
        disableSignup: config.backend?.authentication?.disableSignup ?? false,
      }),
    },
    cookieConsent: {
      domain: `.${provisionHost}`,
      urls: {
        privacyPolicy: 'https://decabill.com/legal/privacy',
        terms: 'https://decabill.com/legal/terms',
      },
    },
  };
  const dockerCompose = `services:
${buildPostgresComposeService({
  containerName: 'decabill-billing-postgres',
  network: 'decabill-billing-network',
  username: config.backend?.database?.username ?? 'postgres',
  password: config.backend?.database?.password ?? 'postgres',
  database: config.backend?.database?.database ?? 'postgres',
})}

${buildValkeyComposeService({
  containerName: 'decabill-billing-valkey',
  network: 'decabill-billing-network',
})}

${buildOpenSearchComposeService({
  containerName: 'decabill-billing-opensearch',
  network: 'decabill-billing-network',
})}

  backend-billing-manager:
    image: ghcr.io/forepath/decabill-billing-api:latest
    pull_policy: always
    container_name: decabill-billing-api
    environment:
${backendApiEnv}
    volumes:
      - billing_file_data:/data
    ports:
      - '${config.backend?.port ?? '3200'}:${config.backend?.port ?? '3200'}'
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
${VALKEY_COMPOSE_DEPENDS_ON}
${OPENSEARCH_COMPOSE_DEPENDS_ON}
    networks:
      - decabill-billing-network
    restart: unless-stopped

  backend-billing-manager-worker:
    image: ghcr.io/forepath/decabill-billing-api:latest
    pull_policy: always
    container_name: decabill-billing-worker
    environment:
${backendWorkerEnv}
    volumes:
      - billing_file_data:/data
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
${VALKEY_COMPOSE_DEPENDS_ON}
${OPENSEARCH_COMPOSE_DEPENDS_ON}
    networks:
      - decabill-billing-network
${buildQueueRoleHealthcheck()}
    restart: unless-stopped

  backend-billing-manager-scheduler:
    image: ghcr.io/forepath/decabill-billing-api:latest
    pull_policy: always
    container_name: decabill-billing-scheduler
    environment:
${backendSchedulerEnv}
    volumes:
      - billing_file_data:/data
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
${VALKEY_COMPOSE_DEPENDS_ON}
${OPENSEARCH_COMPOSE_DEPENDS_ON}
    networks:
      - decabill-billing-network
${buildQueueRoleHealthcheck()}
    restart: unless-stopped

  frontend-billing-console-server:
    image: ghcr.io/forepath/decabill-billing-console-server:latest
    pull_policy: always
    container_name: decabill-billing-console-server
    command: ['/bin/sh', '-c', 'CONFIG=https://${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}:${config.proxy?.httpsPort ?? '443'}/config.json node server.cjs']
    environment:
${frontendEnv}
    ports:
      - '${config.frontend?.port ?? '4202'}:${config.frontend?.port ?? '4202'}'
    networks:
      - decabill-billing-network
    restart: unless-stopped

${buildNginxComposeService({
  containerName: 'decabill-billing-nginx',
  network: 'decabill-billing-network',
  stackDir: DECABILL_BILLING_STACK_DIR,
  httpPort: config.proxy?.httpPort ?? 80,
  httpsPort: config.proxy?.httpsPort ?? 443,
  dependsOn: ['frontend-billing-console-server', 'backend-billing-manager'],
})}

${buildComposeNamedVolumes(['postgres_data', 'valkey_data', 'opensearch_data', 'billing_file_data'])}

${buildComposeBridgeNetwork('decabill-billing-network')}
`;
  const nginxBootstrapConfig = buildDecabillBillingNginxConfig(
    config,
    frontendConfig,
    '/etc/nginx/ssl/bootstrap.crt',
    '/etc/nginx/ssl/bootstrap.key',
  );
  const certificateDir = `/etc/letsencrypt/live/${provisionHost}`;
  const nginxLetsEncryptConfig = buildDecabillBillingNginxConfig(
    config,
    frontendConfig,
    `${certificateDir}/fullchain.pem`,
    `${certificateDir}/privkey.pem`,
  );
  const script = `#!/bin/bash
set -euo pipefail

# Cloud-init user-data script for decabill-billing provisioning

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/decabill-billing-provisioning.log
}

log "Starting server provisioning script (cloud-init user-data)"

log "Verifying network connectivity..."
for i in {1..10}; do
    if ping -c 1 -W 2 8.8.8.8 > /dev/null 2>&1; then
        log "Network is ready"
        break
    fi
    if [ $i -eq 10 ]; then
        log "WARNING: Network connectivity check failed, continuing anyway"
    fi
    sleep 1
done

${buildHostStackBaseScript({ publicKey: config.ssh?.publicKey ?? '' })}

log "Creating decabill-billing directory..."
mkdir -p ${DECABILL_BILLING_STACK_DIR}

log "Creating nginx sites-enabled directory..."
mkdir -p ${DECABILL_BILLING_STACK_DIR}/sites-enabled

log "Creating nginx configuration file..."
cat > ${DECABILL_BILLING_STACK_DIR}/sites-enabled/default.conf <<'${heredocMarker}'
${nginxBootstrapConfig}
${heredocMarker}

log "Creating nginx ssl directory..."
mkdir -p ${DECABILL_BILLING_STACK_DIR}/ssl

log "Generating bootstrap SSL certificate..."
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \\
    -keyout ${DECABILL_BILLING_STACK_DIR}/ssl/bootstrap.key \\
    -out ${DECABILL_BILLING_STACK_DIR}/ssl/bootstrap.crt \\
    -subj "/C=DE/ST=Nordrhein-Westfalen/L=Herford/O=Decabill/CN=${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}" \\
    -addext "subjectAltName=DNS:${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}" 2>/dev/null || {
    log "WARNING: Failed to generate bootstrap SSL certificate, nginx may not start properly"
}

chmod 600 ${DECABILL_BILLING_STACK_DIR}/ssl/bootstrap.key
chmod 644 ${DECABILL_BILLING_STACK_DIR}/ssl/bootstrap.crt

${buildOpenSearchHostSysctlScript()}
log "Creating docker-compose.yaml file..."
cat > ${DECABILL_BILLING_STACK_DIR}/docker-compose.yaml <<'${heredocMarker}'
${dockerCompose}
${heredocMarker}

log "Starting decabill-billing containers..."
cd ${DECABILL_BILLING_STACK_DIR}
docker compose up -d || {
    log "ERROR: Failed to start decabill-billing containers"
    docker compose logs || true
    exit 1
}

${buildCertbotBootstrapScript({
  stackName: 'decabill-billing',
  stackDir: DECABILL_BILLING_STACK_DIR,
  nginxContainerName: 'decabill-billing-nginx',
  fqdn: config.host?.fqdn ?? config.host?.hostname ?? 'localhost',
  letsEncryptEmail,
  letsEncryptNginxConfig: nginxLetsEncryptConfig,
})}

log "decabill-billing provisioning completed successfully at $(date)"
`;

  return Buffer.from(script).toString('base64');
}
