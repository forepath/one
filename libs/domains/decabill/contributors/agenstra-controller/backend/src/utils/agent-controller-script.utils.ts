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
  POSTGRES_PGVECTOR_COMPOSE_IMAGE,
  resolveConsoleAuthenticationMethod,
  VALKEY_COMPOSE_DEPENDS_ON,
} from '@forepath/decabill/backend/util-contributor-host';

import type { AgentControllerProvisioningConfig } from '../types/agent-controller.types';

import { buildAgentControllerNginxConfig } from './agent-controller-nginx.utils';

export function buildAgentControllerProvisioningScript(
  config: AgentControllerProvisioningConfig,
  letsEncryptEmail?: string,
): string {
  const backendEnvBaseLines = [
    // Backend web server configuration
    `HOST: ${config.backend?.host ?? '0.0.0.0'}`,
    `PORT: ${config.backend?.port ?? '3100'}`,
    `WEBSOCKET_NAMESPACE: ${config.backend?.websocketNamespace ?? 'socket/clients'}`,
    `NODE_ENV: ${config.backend?.nodeEnv ?? 'production'}`,
    ...buildPostgresBackendEnvLines(config.backend?.database),
    ...buildValkeyBackendEnvLines('agenstra-controller'),
    ...buildOpenSearchBackendEnvLines('agenstra'),
    `QUEUE_WORKER_CONCURRENCY: 5`,
    // Coordinator / worker scheduler intervals (shared across api, worker, scheduler)
    `EGRESS_EVENTS_INGEST_INTERVAL_MS: 30000`,
    `EGRESS_EVENTS_INGEST_BATCH_SIZE: 10`,
    `CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS: 120000`,
    `CONTEXT_IMPORT_SCHEDULER_CONFIG_BATCH: 3`,
    `CONTEXT_IMPORT_ITEM_BUDGET: 25`,
    `KNOWLEDGE_EMBEDDINGS_REINDEX_INTERVAL_MS: 3600000`,
    `AUTONOMOUS_TICKET_SCHEDULER_INTERVAL_MS: 60000`,
    `AUTONOMOUS_TICKET_SCHEDULER_BATCH_SIZE: 5`,
    `DEPLOYMENT_RUN_POLL_INTERVAL_MS: 30000`,
    `DEPLOYMENT_RUN_POLL_BATCH: 50`,
    `DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS: 300000`,
    `DEPLOYMENT_REALTIME_RELAY_INTERVAL_MS: 5000`,
    // Bull Board (disabled by default for provisioned stacks; set to true + credentials if needed)
    `QUEUE_BULL_BOARD_ENABLED: false`,
    `QUEUE_BULL_BOARD_PATH: /admin/queues`,
    `QUEUE_BULL_BOARD_USERNAME: admin`,
    `QUEUE_BULL_BOARD_PASSWORD: `,
    // Authentication method configuration
    `AUTHENTICATION_METHOD: ${config.backend?.authentication?.authenticationMethod ?? 'api-key'}`,
    `STATIC_API_KEY: ${config.backend?.authentication?.staticApiKey ?? ''}`,
    ...buildOidcEnvLines(config.backend?.authentication?.authenticationMethod, config.backend?.authentication?.oidc),
    ...buildSamlEnvLines(
      config.backend?.authentication?.authenticationMethod,
      config.backend?.authentication?.saml,
      config.host?.fqdn ?? config.host?.hostname ?? 'localhost',
    ),
    // Environment variables for the provisioning providers
    `HETZNER_API_TOKEN: ${config.backend?.provisioning?.hetznerApiToken ?? ''}`,
    `DIGITALOCEAN_API_TOKEN: ${config.backend?.provisioning?.digitaloceanApiToken ?? ''}`,
    // Environment variables for disabling signup
    `DISABLE_SIGNUP: ${config.backend?.authentication?.disableSignup ?? 'false'}`,
    `DISABLE_FORCE_LOGIN_2FA: ${config.backend?.authentication?.disableForceLogin2fa ?? 'false'}`,
    // Environment variables for encryption
    `ENCRYPTION_KEY: ${config.backend?.encryption?.encryptionKey ?? ''}`,
    // Environment variables for users authentication (when AUTHENTICATION_METHOD=users)
    `JWT_SECRET: ${config.backend?.encryption?.jwtSecret ?? ''}`,
    // SMTP / MailHog configuration (for email confirmation and password reset)
    `SMTP_HOST: ${config.backend?.smtp?.host ?? 'mailhog'}`,
    `SMTP_PORT: ${config.backend?.smtp?.port ?? '1025'}`,
    `SMTP_USER: ${config.backend?.smtp?.user ?? ''}`,
    `SMTP_PASSWORD: ${config.backend?.smtp?.password ?? ''}`,
    `EMAIL_FROM: ${config.backend?.smtp?.from ?? 'noreply@localhost'}`,
    // CORS configuration (comma-separated list of allowed origins)
    `CORS_ORIGIN: ${config.backend?.cors?.origin ?? ''}`,
    // Rate limiting configuration
    `RATE_LIMIT_ENABLED: ${config.backend?.rateLimit?.enabled ?? 'false'}`,
    `RATE_LIMIT_TTL: ${config.backend?.rateLimit?.ttl ?? '60'}`,
    `RATE_LIMIT_LIMIT: ${config.backend?.rateLimit?.limit ?? '100'}`,
    // Client workspace (agent-manager) URL SSRF + TLS (mirrors chore/security_improvements provisioning)
    `CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED: ${config.backend?.clientEndpoint?.tlsRejectUnauthorized !== false}`,
    `CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP: ${config.backend?.clientEndpoint?.allowInsecureHttp === true}`,
    `CLIENT_ENDPOINT_ALLOWED_HOSTS: ${
      config.backend?.clientEndpoint?.allowedHosts?.trim() ? config.backend.clientEndpoint.allowedHosts : '*'
    }`,
    // Environment MCP OAuth: signed public callback (IdP → controller → worker)
    `MCP_OAUTH_PUBLIC_BASE_URL: ${
      config.backend?.mcpOAuth?.publicBaseUrl?.trim() ||
      `http://${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}:${config.backend?.port ?? 3100}`
    }`,
    `MCP_OAUTH_CALLBACK_SECRET: ${config.backend?.mcpOAuth?.callbackSecret ?? ''}`,
  ];
  const backendApiEnv = formatEnv([...backendEnvBaseLines, `QUEUE_ROLE: api`]);
  const backendWorkerEnv = formatEnv([...backendEnvBaseLines, `QUEUE_ROLE: worker`]);
  const backendSchedulerEnv = formatEnv([...backendEnvBaseLines, `QUEUE_ROLE: scheduler`]);
  const frontendEnv = formatEnv([
    // Frontend web server configuration
    `HOST: ${config.frontend?.host ?? '0.0.0.0'}`,
    `PORT: ${config.frontend?.port ?? '4100'}`,
    `NODE_ENV: ${config.frontend?.nodeEnv ?? 'production'}`,
    `DEFAULT_LOCALE: ${config.frontend?.defaultLocale ?? 'en'}`,
    // Runtime config proxy hardening: CONFIG_ALLOWED_HOSTS is required in production when CONFIG is set.
    `CONFIG_ALLOWED_HOSTS: ${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}`,
    // Frontend security headers: enforce CSP by default for provisioned instances.
    `CSP_ENFORCE: ${config.frontend?.cspEnforce ?? 'true'}`,
  ]);
  const provisionHost = config.host?.fqdn ?? config.host?.hostname ?? 'localhost';
  const provisionHttpsPort = config.proxy?.httpsPort ?? '443';
  const provisionWebsocketNamespace = config.backend?.websocketNamespace ?? 'socket/clients';
  /** Runtime `/config` overlay for agent-console (`console` section; deep-merged onto baked env). */
  const frontendConfig = {
    application: {
      production: true,
    },
    console: {
      urls: {
        restApi: `https://${provisionHost}:${provisionHttpsPort}/api`,
        websocket: `https://${provisionHost}/${provisionWebsocketNamespace}`,
      },
    },
    authentication: {
      config: buildConsoleAuthenticationConfig(
        resolveConsoleAuthenticationMethod(config.backend?.authentication?.authenticationMethod),
        {
          oidc: config.backend?.authentication?.oidc,
          disableSignup: config.backend?.authentication?.disableSignup ?? false,
        },
      ),
    },
    chatModelOptions: {
      cursor: {},
      opencode: {},
    },
    cookieConsent: {
      domain: `.${provisionHost}`,
      urls: {
        privacyPolicy: 'https://agenstra.com/legal/privacy',
        terms: 'https://agenstra.com/legal/terms',
      },
    },
  };
  const dockerCompose = `services:
${buildPostgresComposeService({
  image: POSTGRES_PGVECTOR_COMPOSE_IMAGE,
  containerName: 'agent-controller-postgres',
  network: 'agent-controller-network',
  username: config.backend?.database?.username ?? 'postgres',
  password: config.backend?.database?.password ?? 'postgres',
  database: config.backend?.database?.database ?? 'postgres',
})}

${buildValkeyComposeService({
  containerName: 'agent-controller-valkey',
  network: 'agent-controller-network',
})}

${buildOpenSearchComposeService({
  containerName: 'agent-controller-opensearch',
  network: 'agent-controller-network',
})}

  backend-agent-controller:
    image: ghcr.io/forepath/agenstra-controller-api:latest
    pull_policy: always
    container_name: agent-controller-api
    environment:
${backendApiEnv}
    ports:
      - '${config.backend?.port ?? '3100'}:${config.backend?.port ?? '3100'}'
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
${VALKEY_COMPOSE_DEPENDS_ON}
${OPENSEARCH_COMPOSE_DEPENDS_ON}
    networks:
      - agent-controller-network
    restart: unless-stopped

  backend-agent-controller-worker:
    image: ghcr.io/forepath/agenstra-controller-api:latest
    pull_policy: always
    container_name: agent-controller-worker
    environment:
${backendWorkerEnv}
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
${VALKEY_COMPOSE_DEPENDS_ON}
${OPENSEARCH_COMPOSE_DEPENDS_ON}
    networks:
      - agent-controller-network
${buildQueueRoleHealthcheck()}
    restart: unless-stopped

  backend-agent-controller-scheduler:
    image: ghcr.io/forepath/agenstra-controller-api:latest
    pull_policy: always
    container_name: agent-controller-scheduler
    environment:
${backendSchedulerEnv}
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
${VALKEY_COMPOSE_DEPENDS_ON}
${OPENSEARCH_COMPOSE_DEPENDS_ON}
    networks:
      - agent-controller-network
${buildQueueRoleHealthcheck()}
    restart: unless-stopped

  frontend-agent-console-server:
    image: ghcr.io/forepath/agenstra-console-server:latest
    pull_policy: always
    container_name: agent-console-server
    command: ['/bin/sh', '-c', 'CONFIG=https://${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}:${config.proxy?.httpsPort ?? '443'}/config.json node server.cjs']
    environment:
${frontendEnv}
    ports:
      - '${config.frontend?.port ?? '4100'}:${config.frontend?.port ?? '4100'}'
    networks:
      - agent-controller-network
    restart: unless-stopped

${buildNginxComposeService({
  containerName: 'agent-controller-nginx',
  network: 'agent-controller-network',
  stackDir: '/opt/agent-controller',
  httpPort: config.proxy?.httpPort ?? 80,
  httpsPort: config.proxy?.httpsPort ?? 443,
  dependsOn: ['frontend-agent-console-server', 'backend-agent-controller'],
})}

${buildComposeNamedVolumes(['postgres_data', 'valkey_data', 'opensearch_data'])}

${buildComposeBridgeNetwork('agent-controller-network')}
`;
  const nginxBootstrapConfig = buildAgentControllerNginxConfig(
    config,
    frontendConfig,
    '/etc/nginx/ssl/bootstrap.crt',
    '/etc/nginx/ssl/bootstrap.key',
  );
  const certificateDir = `/etc/letsencrypt/live/${provisionHost}`;
  const nginxLetsEncryptConfig = buildAgentControllerNginxConfig(
    config,
    frontendConfig,
    `${certificateDir}/fullchain.pem`,
    `${certificateDir}/privkey.pem`,
  );
  const script = `#!/bin/bash
set -euo pipefail

# Cloud-init user-data script for agent-controller provisioning
# This script is executed by cloud-init during server initialization

# Logging function
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/agent-controller-provisioning.log
}

log "Starting server provisioning script (cloud-init user-data)"

# Ensure network is ready (cloud-init should have this ready, but we verify)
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

# Create directory for agent-controller
log "Creating agent-controller directory..."
mkdir -p /opt/agent-controller

# Create nginx sites-enabled directory
log "Creating nginx sites-enabled directory..."
mkdir -p /opt/agent-controller/sites-enabled

# Create nginx configuration file
log "Creating nginx configuration file..."
cat > /opt/agent-controller/sites-enabled/default.conf <<'EOF'
${nginxBootstrapConfig}
EOF

# Create nginx ssl directory
log "Creating nginx ssl directory..."
mkdir -p /opt/agent-controller/ssl

# Generate bootstrap SSL certificate for nginx before Let's Encrypt is available
log "Generating bootstrap SSL certificate..."
mkdir -p /opt/agent-controller/ssl
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout /opt/agent-controller/ssl/bootstrap.key \
    -out /opt/agent-controller/ssl/bootstrap.crt \
    -subj "/C=DE/ST=Nordrhein-Westfalen/L=Herford/O=Agenstra/CN=${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}" \
    -addext "subjectAltName=DNS:${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}" 2>/dev/null || {
    log "WARNING: Failed to generate bootstrap SSL certificate, nginx may not start properly"
}

chmod 600 /opt/agent-controller/ssl/bootstrap.key
chmod 644 /opt/agent-controller/ssl/bootstrap.crt

${buildOpenSearchHostSysctlScript()}
# Create docker-compose.yaml file
log "Creating docker-compose.yaml file..."
cat > /opt/agent-controller/docker-compose.yaml <<'EOF'
${dockerCompose}
EOF

# Start agent-controller container
log "Starting agent-controller container..."
cd /opt/agent-controller
docker compose up -d || {
    log "ERROR: Failed to start agent-controller container"
    docker compose logs || true
    exit 1
}

${buildCertbotBootstrapScript({
  stackName: 'agent-controller',
  stackDir: '/opt/agent-controller',
  nginxContainerName: 'agent-controller-nginx',
  fqdn: config.host?.fqdn ?? config.host?.hostname ?? 'localhost',
  letsEncryptEmail,
  letsEncryptNginxConfig: nginxLetsEncryptConfig,
})}

log "agent-controller provisioning completed successfully at $(date)"
`;

  return Buffer.from(script).toString('base64');
}
