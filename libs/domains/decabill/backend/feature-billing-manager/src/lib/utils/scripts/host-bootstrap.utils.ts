import { shellSingleQuote } from './env.utils';
import { buildSshdHardeningScript } from './ssh-hardening.utils';

/**
 * Shell building blocks shared by the built-in user data (integrated stacks, bare servers, generated script templates)
 * and the add-ons that prepare hosts over SSH. They run on the base images the built-in provisioning supports
 * (BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES): Ubuntu and Debian (apt) and the Enterprise Linux family Rocky Linux,
 * AlmaLinux and CentOS Stream (dnf). Every block expects bash, root, systemd and a `log` function; the package blocks
 * need {@link buildHostPackageManagerScript} earlier in the same script. Kept compact: user data has a size limit.
 */

/** Docker CE repository for the Enterprise Linux family (Rocky, Alma, CentOS Stream, RHEL). */
export const DOCKER_CE_EL_REPO_URL = 'https://download.docker.com/linux/centos/docker-ce.repo';

/** Docker CE repository for Fedora. */
export const DOCKER_CE_FEDORA_REPO_URL = 'https://download.docker.com/linux/fedora/docker-ce.repo';

/**
 * Detects the package manager of the base image and defines `pkg_update`, `pkg_upgrade`, `pkg_install` and
 * `pkg_remove` (apt waits for the dpkg lock). Sets `HOST_PKG` (apt or dnf) and `HOST_OS_ID` (/etc/os-release).
 * Unsupported images (no apt-get or dnf) fail the script.
 */
export function buildHostPackageManagerScript(): string {
  return `HOST_OS_ID="$(. /etc/os-release 2> /dev/null && printf '%s' "\${ID:-}" || true)"
if command -v apt-get &> /dev/null; then
    HOST_PKG=apt; export DEBIAN_FRONTEND=noninteractive
elif command -v dnf &> /dev/null; then
    HOST_PKG=dnf
else
    log "ERROR: unsupported base image \${HOST_OS_ID}"; exit 1
fi
APT_GET="apt-get -o DPkg::Lock::Timeout=300 -y -qq"
pkg_update() { if [ $HOST_PKG = apt ]; then $APT_GET update; else dnf -y -q makecache; fi; }
pkg_upgrade() { if [ $HOST_PKG = apt ]; then $APT_GET upgrade; else dnf -y -q upgrade --refresh; fi; }
pkg_install() { if [ $HOST_PKG = apt ]; then $APT_GET install "$@"; else dnf -y -q install "$@"; fi; }
pkg_remove() { if [ $HOST_PKG = apt ]; then $APT_GET remove "$@"; else dnf -y -q remove "$@"; fi || true; }`;
}

/** Host-wide lock file that serializes package operations of Decabill add-ons (installs, upgrades, removals). */
export const HOST_PACKAGE_LOCK_PATH = '/run/decabill-pkg.lock';

/** Longest wait for the package lock (another add-on's install or an upgrade may hold it). */
export const HOST_PACKAGE_LOCK_WAIT_SECONDS = 1800;

/**
 * Takes the host-wide package lock for the rest of the script (file descriptor 9, released on exit). Add-on scripts run
 * right after provisioning in parallel (Docker, ClamAV, update tooling); apt's own lock timeout alone does not cover
 * dnf or the gaps between two package commands of one script. Needs `log`.
 */
export function buildHostPackageLockScript(): string {
  return `exec 9>${HOST_PACKAGE_LOCK_PATH}
flock -w ${HOST_PACKAGE_LOCK_WAIT_SECONDS} 9 || { log "ERROR: package lock busy"; exit 1; }`;
}

export interface HostSshAccessOptions {
  /** Public key written to /root/.ssh/authorized_keys (quoted, never interpolated). */
  publicKey: string;
  /** `PermitRootLogin` of the generated sshd_config (the hardening drop-in still forbids passwords). */
  permitRootLogin: 'yes' | 'prohibit-password';
  x11Forwarding: boolean;
  /** Extra lines at the top of sshd_config (e.g. `Port 22`). */
  extraConfigLines?: readonly string[];
  /** Keeps the root password from expiring (`chage`), as the stacks always did. */
  neverExpireRootPassword?: boolean;
}

/**
 * Installs the SSH server, adds the access key, writes sshd_config with the image's sftp-server path, applies the
 * hardening drop-in, restores SELinux labels (Enterprise Linux) and restarts sshd under its distribution name.
 */
export function buildHostSshAccessScript(options: HostSshAccessOptions): string {
  const configLines = [
    ...(options.extraConfigLines ?? []),
    'Include /etc/ssh/sshd_config.d/*.conf',
    `PermitRootLogin ${options.permitRootLogin}`,
    'PasswordAuthentication no',
    'KbdInteractiveAuthentication no',
    'UsePAM yes',
    `X11Forwarding ${options.x11Forwarding ? 'yes' : 'no'}`,
    'PrintMotd no',
    'AcceptEnv LANG LC_*',
    'Subsystem sftp __SFTP__',
  ];

  return `log "Configuring SSH access..."
pkg_install openssh-server
mkdir -p /root/.ssh && chmod 700 /root/.ssh
printf '%s\\n' ${shellSingleQuote(options.publicKey)} > /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
SFTP=/usr/lib/openssh/sftp-server
[ -x /usr/libexec/openssh/sftp-server ] && SFTP=/usr/libexec/openssh/sftp-server
cat > /etc/ssh/sshd_config <<'SSHD_CONFIG_EOF'
${configLines.join('\n')}
SSHD_CONFIG_EOF
sed -i "s#__SFTP__#$SFTP#" /etc/ssh/sshd_config
${buildSshdHardeningScript()}
command -v restorecon &> /dev/null && restorecon -R /root/.ssh /etc/ssh || true
systemctl restart ssh 2> /dev/null || systemctl restart sshd${
    options.neverExpireRootPassword ? '\nchage -d 1 -m 0 -M 99999 -I -1 -E -1 root' : ''
  }`;
}

/**
 * Installs Docker Engine with the compose plugin when it is missing (Docker's convenience script on apt images, the
 * Docker CE repository on dnf images, where the convenience script does not support Rocky and Alma), then enables it
 * and waits until it answers. Also installs the tools the stacks need (ca-certificates, curl, openssl).
 */
export function buildHostDockerInstallScript(): string {
  return `pkg_install ca-certificates curl openssl
if ! command -v docker &> /dev/null; then
    if [ $HOST_PKG = apt ]; then
        curl -fsSL https://get.docker.com | sh
    else
        DOCKER_REPO=${shellSingleQuote(DOCKER_CE_EL_REPO_URL)}
        [ "$HOST_OS_ID" = fedora ] && DOCKER_REPO=${shellSingleQuote(DOCKER_CE_FEDORA_REPO_URL)}
        curl -fsSL "$DOCKER_REPO" -o /etc/yum.repos.d/docker-ce.repo
        dnf -y -q install docker-ce docker-ce-cli containerd.io docker-compose-plugin
    fi
fi
docker compose version &> /dev/null || pkg_install docker-compose-plugin
systemctl enable --now docker
for i in {1..30}; do
    docker info &> /dev/null && break
    [ $i -eq 30 ] && { log "ERROR: Docker failed to start"; exit 1; }
    sleep 2
done`;
}

/**
 * Opens TCP ports when firewalld (Enterprise Linux images) or ufw (Vultr images) is running; a no-op elsewhere.
 */
export function buildHostFirewallOpenScript(ports: readonly number[]): string {
  const safePorts = ports.filter((port) => Number.isInteger(port) && port > 0 && port < 65536);

  if (safePorts.length === 0) {
    return '';
  }

  const addPorts = safePorts.map((port) => `--add-port=${port}/tcp`).join(' ');
  // Some provider images ship with ufw enabled and only ssh allowed (Vultr Ubuntu and Debian).
  const allowPorts = safePorts.map((port) => `ufw allow ${port}/tcp`).join(' && ');

  return `if firewall-cmd --state &> /dev/null; then firewall-cmd -q --permanent ${addPorts} && firewall-cmd -q --reload || true; fi
if ufw status 2> /dev/null | grep -q 'Status: active'; then { ${allowPorts}; } > /dev/null || true; fi`;
}

/** Packages Certbot's pip installation needs (Python with venv and headers, Augeas, a compiler, OpenSSL). */
export function buildHostCertbotDependenciesScript(): string {
  return `if [ $HOST_PKG = apt ]; then
    pkg_install python3 python3-dev python3-venv libaugeas-dev gcc openssl
else
    pkg_install python3 python3-devel augeas-libs gcc openssl
fi
pkg_remove certbot`;
}

/**
 * Twice-daily Certbot renewal with a random delay up to an hour, as a systemd timer (minimal images often have no cron
 * daemon). `unitName` becomes a unit name slug; `deployHook` runs after a renewal.
 */
export function buildHostCertbotRenewalScript(options: { unitName: string; deployHook: string }): string {
  const unit = options.unitName.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const path = `/etc/systemd/system/${unit}`;

  return `RENEW=/usr/local/bin/${unit}.sh
printf '#!/bin/sh\\n/usr/local/bin/certbot renew -q --deploy-hook %s\\n' ${shellSingleQuote(
    shellSingleQuote(options.deployHook),
  )} > $RENEW && chmod 755 $RENEW
printf '[Service]\\nType=oneshot\\nExecStart=%s\\n' $RENEW > ${path}.service
printf '[Timer]\\nOnCalendar=*-*-* 00,12:00:00\\nRandomizedDelaySec=3600\\nPersistent=true\\n[Install]\\nWantedBy=timers.target\\n' > ${path}.timer
systemctl daemon-reload && systemctl enable --now ${unit}.timer`;
}

/**
 * Base setup of an integrated stack host: package manager, system update, SSH access (root with key, as the stacks
 * always configured it), Docker and open web ports.
 */
export function buildHostStackBaseScript(options: { publicKey: string; firewallPorts?: readonly number[] }): string {
  return `${buildHostPackageManagerScript()}
pkg_update
pkg_upgrade
${buildHostSshAccessScript({
  publicKey: options.publicKey,
  permitRootLogin: 'yes',
  x11Forwarding: true,
  neverExpireRootPassword: true,
})}
${buildHostDockerInstallScript()}
${buildHostFirewallOpenScript(options.firewallPorts ?? [80, 443])}`;
}
