import {
  buildHostPackageManagerScript,
  buildHostSshAccessScript,
} from '@forepath/decabill/backend/util-contributor-host';

export interface BareServerProvisioningConfig {
  ssh: {
    publicKey: string;
  };
}

export function buildBareServerScriptFromRequest(
  effectiveConfig: Record<string, unknown>,
): BareServerProvisioningConfig {
  const publicKey = effectiveConfig['sshPublicKey'];

  return {
    ssh: {
      publicKey: typeof publicKey === 'string' ? publicKey : '',
    },
  };
}

/**
 * User data for plans without a provisioning process (`service: none`).
 * Installs no product stack: it only applies the SSH access baseline every provisioned host gets
 * (platform key in root's authorized_keys, password authentication disabled) so the customer can
 * reveal the access key and addons/updates can reach the host. Returned base64-encoded like the
 * integrated stacks and custom templates.
 */
export function buildBareServerProvisioningScript(config: BareServerProvisioningConfig): string {
  const publicKey = config.ssh?.publicKey?.trim() ?? '';

  if (!publicKey) {
    throw new Error('Bare server provisioning requires an SSH public key');
  }

  const script = `#!/bin/bash
set -euo pipefail

# Cloud-init user-data script for bare server provisioning (no product stack)

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/bare-server-provisioning.log
}

log "Starting bare server provisioning script (cloud-init user-data)"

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

${buildHostPackageManagerScript()}

log "Updating system packages..."
pkg_update
pkg_upgrade

${buildHostSshAccessScript({
  publicKey,
  permitRootLogin: 'prohibit-password',
  x11Forwarding: false,
  neverExpireRootPassword: true,
})}
log "Bare server provisioning completed"
`;

  return Buffer.from(script).toString('base64');
}
