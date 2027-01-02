import { platformSkillInstallCommand } from './platform-skill-install.utils';

describe('platformSkillInstallCommand', () => {
  const command = platformSkillInstallCommand('/opt/a/SKILL.md', '/opt', '# Skill "$(id)"');

  it('starts without the environment of the container', () => {
    expect(command.slice(0, 5)).toEqual(['/usr/bin/env', '-i', 'PATH=/usr/bin:/bin', '/bin/sh', '-c']);
  });

  it('checks the folders above before it touches the one of the skill', () => {
    expect(command[5].indexOf('for parent in /opt; do')).toBeLessThan(command[5].indexOf('install -d -m 755'));
    expect(command[5]).toContain('mv -fT -- "$tmp" "/opt/a/SKILL.md"');
  });

  it('contains the text only encoded', () => {
    expect(command[5]).not.toContain('$(id)');
    expect(command[5]).toContain(Buffer.from('# Skill "$(id)"').toString('base64'));
  });
});
