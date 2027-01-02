import { spawnSync } from 'node:child_process';

import { buildGvisorHostScript } from '@forepath/shared/backend/util-container-runtime';

import { buildAgentManagerUpdateCommand } from './agent-manager-update.utils';

describe('agent-manager-update.utils', () => {
  describe('buildAgentManagerUpdateCommand', () => {
    it('returns a command that logs to agent-manager-update.log and runs docker compose up -d --pull=always', () => {
      const cmd = buildAgentManagerUpdateCommand();

      expect(cmd).toContain('/var/log/agent-manager-update.log');
      expect(cmd).toContain('cd /opt/agent-manager');
      expect(cmd).toContain('docker compose up -d --pull=always');
      expect(cmd).toContain('ERROR: Update failed');
    });

    it('refreshes the container isolation runtimes with the current host script before pulling', () => {
      const cmd = buildAgentManagerUpdateCommand();
      const encoded = /printf '%s' '([A-Za-z0-9+/=]+)' \| base64 -d/.exec(cmd)?.[1] ?? '';

      expect(Buffer.from(encoded, 'base64').toString('utf-8')).toBe(buildGvisorHostScript());
      expect(cmd).toContain('/opt/agent-manager/agenstra-gvisor.sh install --json');
      expect(cmd.indexOf('agenstra-gvisor.sh install')).toBeLessThan(cmd.indexOf('docker compose up -d --pull=always'));
      // Never fails the update: the previous runtimes stay and the manager probes what it can run.
      expect(cmd).toContain('WARNING: Container isolation refresh failed; keeping the previous runtimes');
    });

    it('fails when docker compose fails (the exit status is not masked by tee)', () => {
      // Stub cd / docker / tee so the command runs in a sandbox: compose fails with exit code 3.
      const harness = `cd() { command cd /tmp; }; tee() { cat; }; docker() { [ "$1" = compose ] && { echo compose-failed; return 3; }; return 0; }; ${buildAgentManagerUpdateCommand()}`;

      for (const shell of ['bash', 'sh']) {
        const result = spawnSync(shell, ['-c', harness], { encoding: 'utf-8' });

        expect(result.status).toBe(1);
        expect(result.stdout).toContain('ERROR: Update failed');
        expect(result.stdout).not.toContain('Update completed');
      }
    });

    it('is valid bash', () => {
      expect(spawnSync('bash', ['-n'], { input: buildAgentManagerUpdateCommand(), encoding: 'utf-8' }).status).toBe(0);
    });
  });
});
