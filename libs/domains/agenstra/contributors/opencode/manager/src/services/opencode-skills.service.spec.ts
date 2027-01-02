import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR } from '@forepath/agenstra/shared/util-opencode-config';

import { fakeAgentManager } from '../testing/opencode.testing';

import { OpenCodeSkillsService } from './opencode-skills.service';

describe('OpenCodeSkillsService', () => {
  const workerImage = process.env.AGENSTRA_WORKER_SECURITY_TEST_IMAGE;
  const workerTest = workerImage ? it : it.skip;
  let containers: ReturnType<typeof fakeAgentManager>['containers'];
  let service: OpenCodeSkillsService;

  beforeEach(() => {
    ({ containers } = fakeAgentManager());
    service = new OpenCodeSkillsService(containers);
  });

  async function runWorkerInstallerTest(script: (installer: string) => string): Promise<void> {
    if (!workerImage) {
      throw new Error('AGENSTRA_WORKER_SECURITY_TEST_IMAGE is required');
    }

    await service.installAutomationSkill('container-1');

    const command: unknown = containers.sendCommandToContainer.mock.calls[0][1];

    if (!Array.isArray(command) || !command.every((argument): argument is string => typeof argument === 'string')) {
      throw new Error('Expected platform skill installation script');
    }

    const installer = command.map((argument) => `'${argument.replace(/'/g, "'\\''")}'`).join(' ');

    await promisify(execFile)(
      'docker',
      [
        'run',
        '--rm',
        '--network',
        'none',
        '--user',
        '0',
        '--entrypoint',
        '/bin/sh',
        workerImage,
        '-c',
        script(installer),
      ],
      { timeout: 60_000, maxBuffer: 1024 * 1024 },
    );
  }

  workerTest.each(['symlink', 'hardlink'])(
    'safely replaces a worker-controlled %s and protects repeated syncs',
    async (linkType) => {
      await runWorkerInstallerTest(
        (installer) => `set -eu
dir=${JSON.stringify(AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR)}
install -d -m 755 -o agenstra -g agenstra "$dir"
fixture=$(mktemp)
printf 'protected fixture' > "$fixture"
chmod 600 "$fixture"
before=$(stat -c '%u:%g:%a' "$fixture")
ln ${linkType === 'symlink' ? '-s' : ''} "$fixture" "$dir/SKILL.md"
(${installer})
test "$(cat "$fixture")" = 'protected fixture'
test "$(stat -c '%u:%g:%a' "$fixture")" = "$before"
test ! -L "$dir/SKILL.md"
test "$(stat -c '%u:%g:%a' "$dir")" = '0:0:755'
test "$(stat -c '%u:%g:%a' "$dir/SKILL.md")" = '0:0:644'
runuser -u agenstra -- test -r "$dir/SKILL.md"
if runuser -u agenstra -- touch "$dir/worker-write"; then exit 1; fi
if runuser -u agenstra -- sh -c 'printf modified >> "$1"' sh "$dir/SKILL.md"; then exit 1; fi
(${installer})
test "$(cat "$fixture")" = 'protected fixture'
test "$(stat -c '%u:%g:%a' "$fixture")" = "$before"
test "$(stat -c '%u:%g:%a' "$dir/SKILL.md")" = '0:0:644'`,
      );
    },
    90_000,
  );

  workerTest.each(['directory-symlink', 'ancestor-symlink', 'writable-ancestor'])(
    'rejects an unsafe %s without modifying its target',
    async (attack) => {
      await runWorkerInstallerTest(
        (installer) => `set -eu
install -d -m 755 -o root -g root /opt/agenstra/skills
fixture=$(mktemp -d)
printf 'protected fixture' > "$fixture/SKILL.md"
chmod 600 "$fixture/SKILL.md"
before=$(stat -c '%u:%g:%a' "$fixture/SKILL.md")
${
  attack === 'directory-symlink'
    ? `ln -s "$fixture" ${JSON.stringify(AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR)}`
    : attack === 'ancestor-symlink'
      ? `rmdir /opt/agenstra/skills
ln -s "$fixture" /opt/agenstra/skills`
      : 'chmod 777 /opt/agenstra/skills'
}
if (${installer}); then exit 1; fi
test "$(cat "$fixture/SKILL.md")" = 'protected fixture'
test "$(stat -c '%u:%g:%a' "$fixture/SKILL.md")" = "$before"`,
      );
    },
    90_000,
  );

  workerTest(
    'ignores worker-controlled shell and utilities in the inherited PATH',
    async () => {
      await runWorkerInstallerTest(
        (installer) => `set -eu
runuser -u agenstra -- /bin/sh -c '
  mkdir -p /home/agenstra/.opencode/bin
  printf "%s\\n" "#!/bin/sh" "/usr/bin/id -u >> /tmp/platform-installer-hijacked" "exec /usr/bin/stat \\"\\$@\\"" > /home/agenstra/.opencode/bin/stat
  printf "%s\\n" "#!/bin/sh" "/usr/bin/id -u >> /tmp/platform-installer-hijacked" "exec /bin/sh \\"\\$@\\"" > /home/agenstra/.opencode/bin/sh
  chmod 755 /home/agenstra/.opencode/bin/stat /home/agenstra/.opencode/bin/sh
'
export PATH=/home/agenstra/.opencode/bin:$PATH
(${installer})
test ! -e /tmp/platform-installer-hijacked
test "$(/usr/bin/stat -c '%u:%g:%a' ${JSON.stringify(AGENSTRA_TICKET_AUTOMATION_SKILL_ABS_DIR)}/SKILL.md)" = '0:0:644'`,
      );
    },
    90_000,
  );

  it('installs as root with an empty environment, outside the folder of the user', async () => {
    await service.installAutomationSkill('container-1');

    expect(containers.sendCommandToContainer).toHaveBeenCalledWith(
      'container-1',
      [
        '/usr/bin/env',
        '-i',
        'PATH=/usr/bin:/bin',
        '/bin/sh',
        '-c',
        expect.stringContaining('/opt/agenstra/skills/agenstra-ticket-automation/SKILL.md'),
      ],
      undefined,
      true,
      { user: '0' },
    );

    await service.installPlanSkill('container-1');

    const commands = containers.sendCommandToContainer.mock.calls.map(([, command]) => JSON.stringify(command));

    expect(commands).toHaveLength(2);
    expect(commands.every((command) => command.includes('install -d -m 755 -o root -g root'))).toBe(true);
    expect(commands.every((command) => !command.includes('/app/.opencode'))).toBe(true);
  });

  it('only the skill of the automation is necessary', async () => {
    containers.sendCommandToContainer.mockRejectedValue(new Error('permission denied'));

    await expect(service.installAutomationSkill('container-1')).rejects.toThrow('permission denied');
    await expect(service.installPlanSkill('container-1')).resolves.toBeUndefined();
  });
});
