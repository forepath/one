import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import {
  NODE_AGENT_BUNDLE_FILE,
  NODE_AGENT_BUNDLE_PATH,
  NODE_AGENT_INSTALL_DIR,
} from '@forepath/decabill/shared/util-node-agent-protocol';

const execFileAsync = promisify(execFile);

const MAX_BUNDLE_BYTES = 64 * 1024 * 1024;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const TENANT_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/** Downloads `url` into the file `destination` (injectable for tests). */
export type BundleDownload = (url: string, tenantId: string, destination: string) => Promise<void>;

/**
 * Downloads with curl, exactly like the installer does for the first install: no shell, https only (plain http only
 * for the loopback development URLs the agent config allows), no redirects, bounded size and time.
 */
export const curlBundleDownload: BundleDownload = async (url, tenantId, destination) => {
  if (!TENANT_PATTERN.test(tenantId)) throw new Error('Invalid tenant');

  const protocol = url.startsWith('https://') ? '=https' : '=http';

  try {
    await execFileAsync(
      'curl',
      [
        '-fsS',
        '--proto',
        protocol,
        '--tlsv1.2',
        '--max-redirs',
        '0',
        '--connect-timeout',
        '10',
        '--max-time',
        '120',
        '--max-filesize',
        String(MAX_BUNDLE_BYTES),
        '-H',
        `x-tenant: ${tenantId}`,
        '-o',
        destination,
        url,
      ],
      { timeout: 130_000, maxBuffer: 64 * 1024 },
    );
  } catch (error) {
    const code = (error as { code?: unknown }).code;

    throw new Error(`Bundle download failed (curl exit ${typeof code === 'number' ? code : 'error'})`);
  }
};

export interface AgentUpdateParams {
  apiBaseUrl: string;
  tenantId: string;
  expectedSha256: string;
  installDir?: string;
  download?: BundleDownload;
}

/**
 * Self-update: downloads the bundle from the same billing API the agent is enrolled with (never from an URL sent by
 * the server) into a temporary file, verifies the sha256 announced over the encrypted session and only then
 * atomically moves it over the installed bundle. The caller exits afterwards; systemd restarts the agent with the new
 * code. On any failure the installed bundle stays untouched and the temporary file is removed.
 */
export async function installAgentUpdate(params: AgentUpdateParams): Promise<void> {
  if (!SHA256_HEX.test(params.expectedSha256)) {
    throw new Error('Invalid bundle checksum');
  }

  const download = params.download ?? curlBundleDownload;
  const dir = params.installDir ?? NODE_AGENT_INSTALL_DIR;
  const target = join(dir, NODE_AGENT_BUNDLE_FILE);
  const temp = `${target}.update`;

  await rm(temp, { force: true });

  try {
    await download(`${params.apiBaseUrl}/${NODE_AGENT_BUNDLE_PATH}`, params.tenantId, temp);

    const bundle = await readFile(temp);

    if (bundle.length === 0 || bundle.length > MAX_BUNDLE_BYTES) {
      throw new Error('Bundle has an invalid size');
    }

    if (createHash('sha256').update(bundle).digest('hex') !== params.expectedSha256) {
      throw new Error('Bundle checksum mismatch');
    }

    await chmod(temp, 0o644);
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}
