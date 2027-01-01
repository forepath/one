import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  COMPOSE_INVALID_EXIT_CODE,
  composeClaimScript,
  composeDeployInput,
  composeDeployScript,
  composeForgetScript,
  composeReadScript,
  composeRemoveScript,
  isComposeProjectName,
  isSafeHostPath,
  parseComposeLsEntry,
  parseComposeReadOutput,
  parseProjectOwners,
  setsOwnershipLabel,
} from './container-manager-compose.utils';

const shop = { name: 'shop', directory: '/opt/compose/shop', configFiles: ['/opt/compose/shop/compose.yaml'] };

describe('container manager compose scripts', () => {
  it('accepts only Docker project names and safe absolute paths', () => {
    expect(isComposeProjectName('shop_2-web')).toBe(true);
    expect(isComposeProjectName('Shop')).toBe(false);
    expect(isComposeProjectName("x'; rm -rf /")).toBe(false);
    expect(isSafeHostPath('/srv/demo/compose.yaml')).toBe(true);
    expect(isSafeHostPath('/srv/../etc/passwd')).toBe(false);
    expect(isSafeHostPath('/srv/my demo/compose.yaml')).toBe(false);
  });

  it('reads project locations from docker compose ls', () => {
    expect(parseComposeLsEntry({ Name: 'demo', ConfigFiles: '/srv/demo/compose.yaml' })).toEqual({
      name: 'demo',
      directory: '/srv/demo',
      configFiles: ['/srv/demo/compose.yaml'],
    });
    expect(
      parseComposeLsEntry({ Name: 'demo', ConfigFiles: '/srv/demo/a.yaml,/srv/demo/b.yaml' })?.configFiles,
    ).toHaveLength(2);
    expect(parseComposeLsEntry({ Name: 'demo', ConfigFiles: "/srv/x';reboot" })).toBeNull();
  });

  it('round-trips files through base64', () => {
    const output = `@@compose\n${Buffer.from('services: {}\n').toString('base64')}\n@@env\n${Buffer.from('A=1').toString('base64')}\n`;

    expect(parseComposeReadOutput(output)).toEqual({ composeYaml: 'services: {}\n', env: 'A=1' });
    expect(parseComposeReadOutput('@@compose\nc2VydmljZXM6IHt9\n@@env\n\n').env).toBe('');
    expect(composeReadScript(shop)).toContain(`head -c 131073 '/opt/compose/shop/compose.yaml' | base64 -w0`);
  });

  it('reads the files from stdin, validates before installing and keeps file content off the command line', () => {
    const files = { composeYaml: 'services:\n  web:\n    image: "nginx\'$(reboot)"\n', env: 'SECRET=1' };
    const script = composeDeployScript(shop, { pull: true, renewVolumes: true }, true);
    const input = composeDeployInput(files);
    const lines = script.split('\n');
    const read = lines.indexOf('IFS= read -r C');
    const validate = lines.findIndex((line) => line.includes('config -q'));
    const install = lines.findIndex((line) => line.startsWith('cp "$T/compose.yaml"'));

    expect(input).toBe(
      `${Buffer.from(files.composeYaml).toString('base64')}\n${Buffer.from('SECRET=1').toString('base64')}\n`,
    );
    expect(script).not.toContain(Buffer.from(files.composeYaml).toString('base64'));
    expect(read).toBeGreaterThan(-1);
    expect(validate).toBeGreaterThan(read);
    expect(lines[validate]).toContain(`exit ${COMPOSE_INVALID_EXIT_CODE}`);
    expect(install).toBeGreaterThan(validate);
    expect(script).toContain(
      `if [ -n "$E" ]; then install -m 600 "$T/.env" '/opt/compose/shop/.env'; else rm -f '/opt/compose/shop/.env'; fi`,
    );
    expect(script).toContain('pull --quiet');
    expect(lines.at(-1)).toBe(
      `docker compose -p 'shop' --project-directory '/opt/compose/shop' -f '/opt/compose/shop/compose.yaml' up -d --remove-orphans --renew-anon-volumes`,
    );
  });

  it('redeploys the current files with force recreate and removes an empty .env', () => {
    expect(composeDeployScript(shop, { forceRecreate: true })).toContain('up -d --remove-orphans --force-recreate');
    expect(composeDeployScript(shop, { forceRecreate: true })).not.toContain('read -r');
    expect(composeDeployInput({ composeYaml: 'x', env: '  ' })).toBe(`${Buffer.from('x').toString('base64')}\n\n`);
  });

  it('takes volumes and the directory only when asked, and only under /opt/compose', () => {
    expect(composeRemoveScript(shop, {})).not.toMatch(/--volumes|rm -rf/);
    expect(composeRemoveScript(shop, { volumes: true, removeDirectory: true })).toMatch(
      /down --remove-orphans --volumes <\/dev\/null\); fi\nrm -rf -- '\/opt\/compose\/shop'$/,
    );
    // Somebody else's folder, with a project that only has the name.
    expect(
      composeRemoveScript(
        { name: 'shop', directory: '/opt/compose/shared', configFiles: ['/opt/compose/shared/compose.yaml'] },
        { removeDirectory: true },
      ),
    ).not.toContain('rm -rf');
    expect(
      composeRemoveScript(
        { name: 'demo', directory: '/srv/demo', configFiles: ['/srv/demo/compose.yaml'] },
        {
          removeDirectory: true,
        },
      ),
    ).not.toContain('rm -rf');
  });

  describe('a project of somebody else with the same name', () => {
    const owner = { module: 'application-store', ref: 'inst-1' };
    let root: string;

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'compose-'));
      mkdirSync(join(root, 'as-blog'));
      writeFileSync(join(root, 'as-blog', 'compose.yaml'), 'services: {}\n');
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    /** Runs a script with a Docker that only writes down what would change something. */
    const run = (script: string, containers: string, volumes: Record<string, string> = {}) => {
      writeFileSync(
        join(root, 'docker'),
        `#!/bin/sh
case "$1 $2" in
  'ps -a') printf '${containers}' ;;
  'volume inspect') case "$*" in
${Object.entries(volumes)
  .map(([name, label]) => `    *' ${name}') echo '${label}' ;;`)
  .join('\n')}
    *) exit 1 ;; esac ;;
  'compose '*) echo "$*" >> '${root}/changes' ;;
esac\n`,
        { mode: 0o755 },
      );

      const { status, stderr } = spawnSync('sh', ['-c', script.replaceAll('/opt/compose', root)], {
        env: { ...process.env, PATH: `${root}:${process.env['PATH']}` },
        encoding: 'utf8',
      });

      return { status, stderr: stderr.trim(), changed: existsSync(join(root, 'changes')) };
    };
    const blog = {
      name: 'as-blog',
      directory: '/opt/compose/as-blog',
      configFiles: ['/opt/compose/as-blog/compose.yaml'],
    };
    const own = 'application-store/inst-1\\n';

    it('is never removed, with or without a label of the add-on', () => {
      const remove = (containers: string) =>
        run(composeRemoveScript(blog, { volumes: true, removeDirectory: true }, { owner }), containers);

      for (const [containers, text] of [
        ['/\\n/\\n', 'foreign:all'],
        ['application-store/inst-2\\n', 'foreign:all'],
        ['', 'foreign:all'],
        [`${own}/\\n`, 'foreign:some'],
      ]) {
        expect(remove(containers)).toEqual({ status: 48, stderr: text, changed: false });
        expect(existsSync(join(root, 'as-blog', 'compose.yaml'))).toBe(true);
      }

      expect(remove(own + own)).toMatchObject({ status: 0, changed: true });
      expect(existsSync(join(root, 'as-blog'))).toBe(false);
    });

    it('is not taken over, and neither are its volumes and its folder', () => {
      const claim = (containers: string, volumes: Record<string, string> = {}) =>
        run(composeClaimScript('as-blog', ['as-blog_data'], { owner }), containers, volumes);

      expect(claim('/\\n')).toMatchObject({ status: 48, stderr: expect.stringContaining('compose project named') });
      expect(claim(`${own}/\\n`)).toMatchObject({
        status: 48,
        stderr: expect.stringContaining('has containers that do not belong to it'),
      });
      expect(claim('')).toMatchObject({ status: 48, stderr: expect.stringContaining('is not empty') });

      // Left by an installation that was interrupted.
      writeFileSync(
        join(root, 'as-blog', 'compose.yaml'),
        'services: { a: { labels:\n  io.decabill.owner: application-store } }\n',
      );
      expect(claim(own, { 'as-blog_data': 'application-store' }).status).toBe(0);
      expect(claim('', { 'as-blog_data': '' })).toMatchObject({
        status: 48,
        stderr: expect.stringContaining('volume named as-blog_data'),
      });

      rmSync(join(root, 'as-blog'), { recursive: true });
      expect(claim('').status).toBe(0);
    });

    it('passes for former owners only when they were named', () => {
      const leftOver = [{ module: 'application-store', ref: 'inst-0' }];
      const remove = (containers: string) => run(composeRemoveScript(blog, {}, { leftOver }), containers).status;

      expect(remove('application-store/inst-0\\n')).toBe(0);
      expect(remove('application-store/inst-0\\napplication-store/inst-1\\n')).toBe(48);
      expect(remove('application-store/inst-0\\n/\\n')).toBe(48);
      expect(
        run(composeClaimScript('as-other', [], { owner, leftOver }), 'application-store/inst-0\\n' + own).status,
      ).toBe(0);
    });

    it('takes back its own files only as long as they are the same', () => {
      const file = join(root, 'as-blog', 'compose.yaml');
      const forget = (text: string) => {
        spawnSync('sh', ['-c', composeForgetScript('as-blog', true).replaceAll('/opt/compose', root)], {
          input: composeDeployInput({ composeYaml: text, env: '' }),
        });

        return existsSync(file);
      };

      expect(forget('services: { other: {} }\n')).toBe(true);
      expect(forget('services: {}\n')).toBe(false);
      expect(existsSync(join(root, 'as-blog'))).toBe(false);
    });

    it('a folder without a project is not overwritten by a new project of the customer', () => {
      expect(run(composeClaimScript('as-blog', [], {}), '').status).toBe(48);
      rmSync(join(root, 'as-blog', 'compose.yaml'));
      expect(run(composeClaimScript('as-blog', [], {}), '').status).toBe(0);
    });
  });

  it('reads the owners of a project, or nothing in doubt', () => {
    expect(parseProjectOwners(['application-store/a', 'application-store/a', 'x/b', ''])).toEqual([
      { module: 'application-store', ref: 'a' },
      { module: 'x', ref: 'b' },
    ]);

    for (const lines of [[], [''], ['/'], ['application-store/a', '/'], ['application-store/'], ['a/b/c']]) {
      expect(parseProjectOwners(lines)).toBeNull();
    }
  });

  it('detects reserved ownership labels, also escaped or interpolated', () => {
    expect(setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      io.decabill.owner: x\n')).toBe(
      true,
    );
    expect(
      setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      "io.decabill\\x2eowner": x\n'),
    ).toBe(true);
    expect(setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      - "${A}${B}=x"\n')).toBe(true);
    expect(setsOwnershipLabel('networks:\n  n:\n    labels:\n      "io.decabill\\x2eowner-ref": x\n')).toBe(true);
    expect(setsOwnershipLabel('services:\n  app:\n    image: nginx\n    labels:\n      com.example.team: web\n')).toBe(
      false,
    );
  });
});
