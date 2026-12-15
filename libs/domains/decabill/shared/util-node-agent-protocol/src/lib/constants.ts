/**
 * Wire constants shared by the Decabill billing API and the node agent. Changing a value here changes the protocol:
 * bump {@link NODE_AGENT_PROTOCOL_VERSION} when a change is not backwards compatible.
 */

/** Protocol version spoken by this build. The server accepts agents within {@link NODE_AGENT_MIN_PROTOCOL_VERSION}..current. */
export const NODE_AGENT_PROTOCOL_VERSION = 1;
export const NODE_AGENT_MIN_PROTOCOL_VERSION = 1;

/** Domain separation label prefixed to every signed transcript and key derivation. */
export const NODE_AGENT_PROTOCOL_LABEL = 'decabill-node-agent/v1';

/** Socket.IO namespace of the agent channel (below the API origin, not below the global `/api` prefix). */
export const NODE_AGENT_SOCKET_NAMESPACE = 'socket/node-agents';

/** Public HTTP routes (below the global API prefix). */
export const NODE_AGENT_PUBLIC_PATH = 'public/node-agent';
export const NODE_AGENT_ENROLL_PATH = `${NODE_AGENT_PUBLIC_PATH}/enroll`;
export const NODE_AGENT_BUNDLE_PATH = `${NODE_AGENT_PUBLIC_PATH}/bundle`;

/** Header carrying the one-time enrollment token (kept out of URLs and access logs). */
export const NODE_AGENT_ENROLLMENT_TOKEN_HEADER = 'x-decabill-enrollment-token';

/**
 * Default TCP port of the agent's own TLS listener. Chosen to stay clear of well-known web (80/443/8000-9999),
 * game (Minecraft 25565, Source 27015-27050, Unreal/ARK 7777-7787, Rust 28015, Valheim 2456-2458, Bedrock 19132,
 * Zomboid 16261, Factorio 34197), voice (TeamSpeak 9987/10011/30033, Mumble 64738, STUN 3478) and orchestration
 * ports (MicroK8s 16443, kubelet 10250, etcd 2379/2380, Docker 2375/2376), and below the Linux ephemeral port range
 * (32768-60999) so outbound connections can never occupy it first.
 */
export const NODE_AGENT_DEFAULT_LISTEN_PORT = 17443;

/** Listener probe route; everything else on the listener answers 404. */
export const NODE_AGENT_PROBE_PATH = '/v1/probe';
export const NODE_AGENT_PROBE_HEADER = 'x-decabill-probe';

/** Allowed clock skew for signed connect assertions and probes. */
export const NODE_AGENT_MAX_CLOCK_SKEW_MS = 60_000;

/** Plaintext bytes per encrypted frame; larger messages are split into chunks. */
export const NODE_AGENT_FRAME_CHUNK_BYTES = 192 * 1024;
/** Upper bound of one reassembled message. */
export const NODE_AGENT_MAX_MESSAGE_BYTES = 16 * 1024 * 1024;
/** Frames per session direction before the agent reconnects to renew the session keys. */
export const NODE_AGENT_MAX_FRAMES_PER_SESSION = 1_000_000;
/** Session age after which the agent reconnects to renew the session keys. */
export const NODE_AGENT_MAX_SESSION_AGE_MS = 12 * 60 * 60_000;

/** Output cap per stream (stdout / stderr) of one executed action. */
export const NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
export const NODE_AGENT_MAX_ACTION_TIMEOUT_MS = 2 * 60 * 60_000;

/** Install layout on the node (documented; the installer and the agent must agree). */
export const NODE_AGENT_INSTALL_DIR = '/opt/decabill-node-agent';
export const NODE_AGENT_CONFIG_DIR = '/etc/decabill-node-agent';
export const NODE_AGENT_STATE_DIR = '/var/lib/decabill-node-agent';
export const NODE_AGENT_RUNTIME_DIR = '/run/decabill-node-agent';
export const NODE_AGENT_SERVICE_NAME = 'decabill-node-agent';
/** Installed bundle file (`.cjs`: always CommonJS, whatever package.json is above it). */
export const NODE_AGENT_BUNDLE_FILE = 'agent.cjs';
