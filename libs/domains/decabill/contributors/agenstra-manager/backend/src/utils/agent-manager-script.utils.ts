import {
  buildCertbotBootstrapScript,
  buildComposeBridgeNetwork,
  buildComposeNamedVolumes,
  buildHostStackBaseScript,
  buildNginxComposeService,
  buildOidcEnvLines,
  buildPostgresBackendEnvLines,
  buildPostgresComposeService,
  formatEnvLines,
  POSTGRES_COMPOSE_DEPENDS_ON,
} from '@forepath/decabill/backend/util-contributor-host';
import { buildGvisorInstallScript } from '@forepath/shared/backend/util-container-runtime';

import type { AgentManagerProvisioningConfig } from '../types/agent-manager.types';

/** Docker bridge shared by the manager and its agent workers (compose `name:` keeps it unprefixed). */
const AGENT_MANAGER_NETWORK = 'agent-manager-network';

export function buildAgentManagerProvisioningScript(
  config: AgentManagerProvisioningConfig,
  letsEncryptEmail?: string,
): string {
  const backendEnv = formatEnvLines([
    `HOST: ${config.backend?.host ?? '0.0.0.0'}`,
    `PORT: ${config.backend?.port ?? '3000'}`,
    `WEBSOCKET_NAMESPACE: ${config.backend?.websocketNamespace ?? 'socket/agents'}`,
    `NODE_ENV: ${config.backend?.nodeEnv ?? 'production'}`,
    ...buildPostgresBackendEnvLines(config.backend?.database),
    `AUTHENTICATION_METHOD: ${config.backend?.authentication?.authenticationMethod ?? 'api-key'}`,
    `STATIC_API_KEY: ${config.backend?.authentication?.staticApiKey ?? ''}`,
    ...buildOidcEnvLines(config.backend?.authentication?.authenticationMethod, config.backend?.authentication?.oidc, {
      role: 'manager',
    }),
    `ENCRYPTION_KEY: ${config.backend?.encryption?.encryptionKey ?? ''}`,
    `JWT_SECRET: ${config.backend?.encryption?.jwtSecret ?? ''}`,
    // Agent workers join the manager bridge so the worker context MCP server can reach the manager API.
    `AGENT_DOCKER_NETWORK: ${AGENT_MANAGER_NETWORK}`,
    `AGENT_CONTEXT_MCP_MANAGER_URL: http://agent-manager-api:${config.backend?.port ?? '3000'}/api`,
    ...(config.backend?.encryption?.contextTokenSecret
      ? [`AGENT_CONTEXT_TOKEN_SECRET: ${config.backend.encryption.contextTokenSecret}`]
      : []),
    `SMTP_HOST: ${config.backend?.smtp?.host ?? 'mailhog'}`,
    `SMTP_PORT: ${config.backend?.smtp?.port ?? '1025'}`,
    `SMTP_USER: ${config.backend?.smtp?.user ?? ''}`,
    `SMTP_PASSWORD: ${config.backend?.smtp?.password ?? ''}`,
    `EMAIL_FROM: ${config.backend?.smtp?.from ?? 'noreply@localhost'}`,
    `CORS_ORIGIN: ${config.backend?.cors?.origin ?? ''}`,
    ...(config.backend?.git
      ? [
          ...(config.backend.git.setupMode === 'empty'
            ? [`GIT_REPOSITORY_SETUP_MODE: empty`]
            : [
                ...(config.backend.git.setupMode === 'clone' ? [`GIT_REPOSITORY_SETUP_MODE: clone`] : []),
                ...(config.backend.git.repositoryUrl
                  ? [`GIT_REPOSITORY_URL: ${config.backend.git.repositoryUrl}`]
                  : []),
                ...(config.backend.git.username ? [`GIT_USERNAME: ${config.backend.git.username}`] : []),
                ...(config.backend.git.token ? [`GIT_TOKEN: ${config.backend.git.token}`] : []),
                ...(config.backend.git.password ? [`GIT_PASSWORD: ${config.backend.git.password}`] : []),
                ...(config.backend.git.privateKey ? [`GIT_PRIVATE_KEY: ${config.backend.git.privateKey}`] : []),
                ...(config.backend.git.commitAuthorName
                  ? [`GIT_COMMIT_AUTHOR_NAME: ${config.backend.git.commitAuthorName}`]
                  : []),
                ...(config.backend.git.commitAuthorEmail
                  ? [`GIT_COMMIT_AUTHOR_EMAIL: ${config.backend.git.commitAuthorEmail}`]
                  : []),
              ]),
        ]
      : []),
  ]);
  const dockerCompose = `services:
${buildPostgresComposeService({
  containerName: 'agent-manager-postgres',
  network: AGENT_MANAGER_NETWORK,
  username: config.backend?.database?.username ?? 'postgres',
  password: config.backend?.database?.password ?? 'postgres',
  database: config.backend?.database?.database ?? 'postgres',
})}

  backend-agent-manager:
    image: ghcr.io/forepath/agenstra-manager-api:latest
    pull_policy: always
    container_name: agent-manager-api
    environment:
${backendEnv}
    ports:
      - '${config.backend?.port ?? '3000'}:${config.backend?.port ?? '3000'}'
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
    depends_on:
${POSTGRES_COMPOSE_DEPENDS_ON}
    networks:
      - agent-manager-network
    restart: unless-stopped

${buildNginxComposeService({
  containerName: 'agent-manager-nginx',
  network: AGENT_MANAGER_NETWORK,
  stackDir: '/opt/agent-manager',
  httpPort: config.proxy?.httpPort ?? 80,
  httpsPort: config.proxy?.httpsPort ?? 443,
  dependsOn: ['backend-agent-manager'],
})}

${buildComposeNamedVolumes(['postgres_data'])}

${buildComposeBridgeNetwork(AGENT_MANAGER_NETWORK)}
`;
  const nginxBootstrapConfig = `
server {
    listen ${config.proxy?.httpPort ?? '80'};
    server_name ${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'};

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
        default_type "text/plain";
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen ${config.proxy?.httpsPort ?? '443'} ssl http2;
    server_name ${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'};

    ssl_certificate /etc/nginx/ssl/bootstrap.crt;
    ssl_certificate_key /etc/nginx/ssl/bootstrap.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    location / {
        proxy_pass http://agent-manager-api:${config.backend?.port ?? '3000'};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket/ {
        proxy_pass http://agent-manager-api:${config.backend?.port ?? '3000'};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    location /socket.io/ {
        proxy_pass http://agent-manager-api:${config.backend?.port ?? '3000'};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
`;
  const nginxLetsEncryptConfig = `
server {
    listen ${config.proxy?.httpPort ?? '80'};
    server_name ${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'};

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
        default_type "text/plain";
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen ${config.proxy?.httpsPort ?? '443'} ssl http2;
    server_name ${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'};

    ssl_certificate /etc/letsencrypt/live/${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    location / {
        proxy_pass http://agent-manager-api:${config.backend?.port ?? '3000'};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket/ {
        proxy_pass http://agent-manager-api:${config.backend?.port ?? '3000'};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }

    location /socket.io/ {
        proxy_pass http://agent-manager-api:${config.backend?.port ?? '3000'};
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
`;
  const script = `#!/bin/bash
set -euo pipefail

# Cloud-init user-data script for agent-manager provisioning
# This script is executed by cloud-init during server initialization

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/agent-manager-provisioning.log
}

log "Starting server provisioning script (cloud-init user-data)"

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

${buildGvisorInstallScript()}

# Create directory for agent-manager
log "Creating agent-manager directory..."
mkdir -p /opt/agent-manager

# Create nginx sites-enabled directory
log "Creating nginx sites-enabled directory..."
mkdir -p /opt/agent-manager/sites-enabled

log "Creating nginx configuration file..."
cat > /opt/agent-manager/sites-enabled/default.conf <<'EOF'
${nginxBootstrapConfig}
EOF

# Create nginx ssl directory
log "Creating nginx ssl directory..."
mkdir -p /opt/agent-manager/ssl

# Generate bootstrap SSL certificate for nginx before Let's Encrypt is available
log "Generating bootstrap SSL certificate..."
mkdir -p /opt/agent-manager/ssl
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout /opt/agent-manager/ssl/bootstrap.key \
    -out /opt/agent-manager/ssl/bootstrap.crt \
    -subj "/C=DE/ST=Nordrhein-Westfalen/L=Herford/O=Agenstra/CN=${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}" \
    -addext "subjectAltName=DNS:${config.host?.fqdn ?? config.host?.hostname ?? 'localhost'}" 2>/dev/null || {
    log "WARNING: Failed to generate bootstrap SSL certificate, nginx may not start properly"
}

chmod 600 /opt/agent-manager/ssl/bootstrap.key
chmod 644 /opt/agent-manager/ssl/bootstrap.crt

# Create docker-compose.yaml file
log "Creating docker-compose.yaml file..."
cat > /opt/agent-manager/docker-compose.yaml <<'EOF'
${dockerCompose}
EOF

# Start agent-manager container
log "Starting agent-manager container..."
cd /opt/agent-manager
docker compose up -d || {
    log "ERROR: Failed to start agent-manager container"
    docker compose logs || true
    exit 1
}

${buildCertbotBootstrapScript({
  stackName: 'agent-manager',
  stackDir: '/opt/agent-manager',
  nginxContainerName: 'agent-manager-nginx',
  fqdn: config.host?.fqdn ?? config.host?.hostname ?? 'localhost',
  letsEncryptEmail,
  letsEncryptNginxConfig: nginxLetsEncryptConfig,
})}

log "agent-manager provisioning completed successfully at $(date)"
`;

  return Buffer.from(script).toString('base64');
}
