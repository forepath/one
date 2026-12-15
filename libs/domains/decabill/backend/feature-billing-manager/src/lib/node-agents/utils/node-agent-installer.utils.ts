import {
  NODE_AGENT_BUNDLE_FILE,
  NODE_AGENT_BUNDLE_PATH,
  NODE_AGENT_CONFIG_DIR,
  NODE_AGENT_INSTALL_DIR,
  NODE_AGENT_RUNTIME_DIR,
  NODE_AGENT_SERVICE_NAME,
  NODE_AGENT_STATE_DIR,
} from '@forepath/decabill/shared/util-node-agent-protocol';

/**
 * Node.js runtime installed for the agent: the official tarball at a pinned version, verified against checksums kept
 * here (not against a checksum file from the same download host). Same release line as the billing API image.
 */
export const NODE_AGENT_NODE_VERSION = '26.13.1';
export const NODE_AGENT_NODE_SHA256: Readonly<Record<'x64' | 'arm64', string>> = {
  x64: '5c063e46bab0fbc1c17cc445d7ff129cbdcd0471be6ed83b6ab864f8143bc864',
  arm64: '89e1853138db51e8b82d3e98ba9c0d3f2956a28e5e55ea1b7e12d25aae92d5dd',
};

const SHA256_HEX = /^[0-9a-f]{64}$/;

export interface NodeAgentInstallerParams {
  apiBaseUrl: string;
  socketUrl: string;
  tenantId: string;
  /** Id of the agent row the enrollment token belongs to; the agent keeps it instead of trusting the response. */
  nodeId: string;
  enrollmentToken: string;
  serverKeyFingerprint: string;
  /** Public server signing key (raw, base64url); the agent pins it and checks the enrollment response against it. */
  serverPublicKey: string;
  bundleSha256: string;
  listenPort: number;
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Bash installer run by cloud-init (or over SSH for existing servers): installs Node.js, downloads and verifies the agent
 * bundle from the billing API, writes the agent config (one-time enrollment token, node id, pinned server key and its fingerprint) and
 * a hardened systemd unit, then starts the agent. Idempotent: re-running replaces the bundle and config.
 * The scripts of the service itself are not part of this installer: the agent receives them as queued actions.
 */
export function buildNodeAgentInstallerScript(params: NodeAgentInstallerParams): string {
  if (!SHA256_HEX.test(params.bundleSha256)) {
    throw new Error('Invalid agent bundle checksum');
  }

  const config = JSON.stringify(
    {
      apiBaseUrl: params.apiBaseUrl,
      socketUrl: params.socketUrl,
      tenantId: params.tenantId,
      nodeId: params.nodeId,
      serverKeyFingerprint: params.serverKeyFingerprint,
      serverPublicKey: params.serverPublicKey,
      enrollmentToken: params.enrollmentToken,
      listenPort: params.listenPort,
      listenEnabled: true,
    },
    null,
    2,
  );
  const bundleUrl = `${params.apiBaseUrl}/${NODE_AGENT_BUNDLE_PATH}`;

  return `#!/bin/bash
# Decabill node agent installer: Node.js ${NODE_AGENT_NODE_VERSION} + agent bundle + systemd unit.
set -euo pipefail
umask 077
export DEBIAN_FRONTEND=noninteractive
log() { echo "[decabill-node-agent] $*"; }

case "$(uname -m)" in
  x86_64|amd64) NODE_ARCH=x64; NODE_SHA256=${shellSingleQuote(NODE_AGENT_NODE_SHA256.x64)} ;;
  aarch64|arm64) NODE_ARCH=arm64; NODE_SHA256=${shellSingleQuote(NODE_AGENT_NODE_SHA256.arm64)} ;;
  *) log "unsupported architecture $(uname -m)"; exit 1 ;;
esac

retry() {
  local attempt
  for attempt in $(seq 1 30); do
    if "$@"; then return 0; fi
    sleep 10
  done
  return 1
}

# Tools for the download plus libatomic, which the official Node.js binaries link against (missing on minimal images).
if command -v apt-get >/dev/null 2>&1; then
  if ! dpkg -s libatomic1 curl ca-certificates xz-utils openssl >/dev/null 2>&1; then
    retry apt-get update -y
    retry apt-get install -y --no-install-recommends curl ca-certificates xz-utils openssl libatomic1
  fi
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y curl ca-certificates xz openssl libatomic
fi

NODE_DIR=${shellSingleQuote(NODE_AGENT_INSTALL_DIR)}/node
NODE_TARBALL="node-v${NODE_AGENT_NODE_VERSION}-linux-$NODE_ARCH.tar.xz"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
mkdir -p ${shellSingleQuote(NODE_AGENT_INSTALL_DIR)} ${shellSingleQuote(NODE_AGENT_CONFIG_DIR)} ${shellSingleQuote(NODE_AGENT_STATE_DIR)}
chmod 755 ${shellSingleQuote(NODE_AGENT_INSTALL_DIR)}
chmod 700 ${shellSingleQuote(NODE_AGENT_CONFIG_DIR)} ${shellSingleQuote(NODE_AGENT_STATE_DIR)}

if [ ! -x "$NODE_DIR/bin/node" ] || [ "$("$NODE_DIR/bin/node" --version 2>/dev/null)" != "v${NODE_AGENT_NODE_VERSION}" ]; then
  log "installing Node.js ${NODE_AGENT_NODE_VERSION} ($NODE_ARCH)"
  retry curl -fsSL --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 300 \\
    -o "$WORK_DIR/$NODE_TARBALL" "https://nodejs.org/dist/v${NODE_AGENT_NODE_VERSION}/$NODE_TARBALL"
  echo "$NODE_SHA256  $WORK_DIR/$NODE_TARBALL" | sha256sum -c --status
  rm -rf "$NODE_DIR.new"
  mkdir -p "$NODE_DIR.new"
  tar -xJf "$WORK_DIR/$NODE_TARBALL" -C "$NODE_DIR.new" --strip-components=1 --no-same-owner
  rm -rf "$NODE_DIR"
  mv "$NODE_DIR.new" "$NODE_DIR"
fi
# Fail here (visible in the cloud-init log) instead of a crash-looping service when the runtime cannot start.
if [ "$("$NODE_DIR/bin/node" --version 2>&1)" != "v${NODE_AGENT_NODE_VERSION}" ]; then
  log "Node.js does not start on this system: $("$NODE_DIR/bin/node" --version 2>&1 | head -1)"
  exit 1
fi

log "downloading the agent bundle"
retry curl -fsS --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 120 \\
  -H "x-tenant: ${params.tenantId.replace(/[^A-Za-z0-9_.-]/g, '')}" -o "$WORK_DIR/agent.cjs" ${shellSingleQuote(bundleUrl)}
echo ${shellSingleQuote(`${params.bundleSha256}  `)}"$WORK_DIR/agent.cjs" | sha256sum -c --status
install -m 0644 "$WORK_DIR/agent.cjs" ${shellSingleQuote(`${NODE_AGENT_INSTALL_DIR}/${NODE_AGENT_BUNDLE_FILE}`)}

log "writing the agent configuration"
cat > ${shellSingleQuote(`${NODE_AGENT_CONFIG_DIR}/agent.json`)} <<'DECABILL_NODE_AGENT_CONFIG'
${config}
DECABILL_NODE_AGENT_CONFIG
chmod 600 ${shellSingleQuote(`${NODE_AGENT_CONFIG_DIR}/agent.json`)}
# A re-installation enrolls again with the new token.
rm -f ${shellSingleQuote(`${NODE_AGENT_STATE_DIR}/state.json`)}

cat > /etc/systemd/system/${NODE_AGENT_SERVICE_NAME}.service <<'DECABILL_NODE_AGENT_UNIT'
[Unit]
Description=Decabill node agent
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
ExecStart=${NODE_AGENT_INSTALL_DIR}/node/bin/node ${NODE_AGENT_INSTALL_DIR}/${NODE_AGENT_BUNDLE_FILE}
Restart=always
RestartSec=5
# 78: revoked / not enrollable, do not restart.
RestartPreventExitStatus=78
RuntimeDirectory=${NODE_AGENT_RUNTIME_DIR.replace('/run/', '')}
RuntimeDirectoryMode=0700
StateDirectory=${NODE_AGENT_STATE_DIR.replace('/var/lib/', '')}
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=false
LimitNOFILE=65536
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
DECABILL_NODE_AGENT_UNIT

systemctl daemon-reload
systemctl enable ${NODE_AGENT_SERVICE_NAME}.service
systemctl restart ${NODE_AGENT_SERVICE_NAME}.service
log "agent installed; it enrolls and receives its tasks from Decabill"
`;
}
