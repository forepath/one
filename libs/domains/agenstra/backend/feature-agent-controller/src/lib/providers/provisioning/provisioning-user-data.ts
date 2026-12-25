import { buildGvisorInstallScript } from '@forepath/shared/backend/util-container-runtime';
import { BadRequestException } from '@nestjs/common';

/**
 * Cloud-init user data that turns a new Ubuntu server into an agent-manager host: Docker, container isolation and the
 * agent-manager stack from the workspace configuration. The same script runs at every provider.
 *
 * @param additionalUserData - Configuration of the provisioning service (base64 encoded or plain text)
 */
export function buildAgentManagerUserData(additionalUserData: string): string {
  // Decode additional user data if it's base64, otherwise use as-is
  let decodedAdditionalUserData = '';

  if (additionalUserData && additionalUserData.trim()) {
    try {
      decodedAdditionalUserData = Buffer.from(additionalUserData, 'base64').toString('utf-8');
    } catch {
      // If decoding fails, assume it's already plain text
      decodedAdditionalUserData = additionalUserData;
    }
  }

  const hasAdditionalUserData = Boolean(decodedAdditionalUserData && decodedAdditionalUserData.trim());

  if (!hasAdditionalUserData) {
    throw new BadRequestException(
      'Provisioning user data is missing. Please provision servers through the provisioning service to supply configuration.',
    );
  }

  // Cloud-init compatible user-data script
  // Cloud-init recognizes scripts starting with #!/bin/bash or #!/bin/sh
  // The script will be executed by cloud-init during instance initialization
  return `#!/bin/bash
set -euo pipefail

# Cloud-init user-data script for agent-manager provisioning
# This script is executed by cloud-init during server initialization

# Logging function
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/agent-manager-provisioning.log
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

# Update system
export DEBIAN_FRONTEND=noninteractive
log "Updating system packages..."
apt-get update -qq
apt-get upgrade -y -qq

# Install openssl for SSL certificate generation
log "Installing openssl..."
apt-get install -y openssl

# Install Docker using the convenience script
# Official method: https://docs.docker.com/engine/install/ubuntu/#install-using-the-convenience-script
log "Installing prerequisites for Docker installation..."
apt-get update -qq
apt-get install -y ca-certificates curl

log "Installing Docker using convenience script..."
curl -fsSL https://get.docker.com -o get-docker.sh
sh ./get-docker.sh
rm -f get-docker.sh

# Start and enable Docker service
log "Starting Docker service..."
systemctl enable docker
systemctl start docker

# Wait for Docker to be ready and verify it's working
log "Waiting for Docker to be ready..."
for i in {1..30}; do
    if docker info > /dev/null 2>&1; then
        log "Docker is ready"
        break
    fi
    if [ $i -eq 30 ]; then
        log "ERROR: Docker failed to start after 30 attempts"
        exit 1
    fi
    sleep 2
done

# Verify Docker is working
if ! docker info > /dev/null 2>&1; then
    log "ERROR: Docker is not working properly"
    exit 1
fi

${buildGvisorInstallScript()}

# Pull agent-manager image
log "Pulling agent-manager image..."
docker pull ghcr.io/forepath/agenstra-manager-api:latest || {
    log "WARNING: Failed to pull agent-manager image, will try again later"
}

# Create directory for agent-manager
log "Creating agent-manager directory..."
mkdir -p /opt/agent-manager

# Additional user data if provided (for authentication configuration, etc.)
${
  decodedAdditionalUserData
    ? `log "Applying provisioning service configuration..."
${decodedAdditionalUserData}`
    : ''
}

# Ensure docker-compose.yml exists
if [ ! -f /opt/agent-manager/docker-compose.yml ]; then
    log "ERROR: docker-compose.yml was not created"
    exit 1
fi

# Start agent-manager container
log "Starting agent-manager container..."
cd /opt/agent-manager
docker compose up -d || {
    log "ERROR: Failed to start agent-manager container"
    docker compose logs || true
    exit 1
}

# Wait a moment for container to start
sleep 3

# Wait for postgres to be healthy before checking agent-manager
log "Waiting for postgres to be healthy..."
sleep 5

# Verify containers are running
if docker ps | grep -q agent-manager-postgres && docker ps | grep -q agent-manager-api && docker ps | grep -q agent-manager-nginx; then
    log "SUCCESS: All containers are running"
    docker ps | grep -E "(agent-manager-postgres|agent-manager-api|agent-manager-nginx)"
else
    log "ERROR: One or more containers are not running"
    docker compose ps || true
    docker compose logs || true
    exit 1
fi

log "Agent-manager provisioning completed successfully at $(date)"
`;
}
