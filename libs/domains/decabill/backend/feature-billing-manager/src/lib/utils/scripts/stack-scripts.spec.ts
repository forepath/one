import { spawnSync } from 'child_process';

import { buildHostStackBaseScript } from '@forepath/decabill/backend/util-contributor-host';

import { DOCKER_ENSURE_SCRIPT } from '../../contributors/container-manager/utils/container-manager-docker.utils';

import { buildBareServerProvisioningScript, buildBareServerScriptFromRequest } from './bare-server.utils';

const PUBLIC_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample decabill';

function decode(base64: string): string {
  return Buffer.from(base64, 'base64').toString('utf-8');
}

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) {
    // bash is missing on the test host: nothing to check.
    return null;
  }

  return result.status === 0 ? null : result.stderr;
}

describe('scripts of the host', () => {
  it('produces valid bash for every built-in script', () => {
    const scripts: Record<string, string> = {
      stackBase: `log() { :; }\n${buildHostStackBaseScript({ publicKey: PUBLIC_KEY })}`,
      bare: decode(buildBareServerProvisioningScript(buildBareServerScriptFromRequest({ sshPublicKey: PUBLIC_KEY }))),
      dockerEnsure: DOCKER_ENSURE_SCRIPT,
    };

    for (const [name, script] of Object.entries(scripts)) {
      expect({ name, error: bashSyntaxError(script) }).toEqual({ name, error: null });
    }
  });
});
