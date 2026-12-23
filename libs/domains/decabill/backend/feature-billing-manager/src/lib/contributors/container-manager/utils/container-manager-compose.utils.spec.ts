import {
  COMPOSE_INVALID_EXIT_CODE,
  composeDeployInput,
  composeDeployScript,
  composeReadScript,
  composeRemoveScript,
  isComposeProjectName,
  isSafeHostPath,
  parseComposeLsEntry,
  parseComposeReadOutput,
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
    expect(composeReadScript(shop)).toContain(`base64 -w0 '/opt/compose/shop/compose.yaml'`);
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
      /down --remove-orphans --volumes\nrm -rf -- '\/opt\/compose\/shop'/,
    );
    expect(
      composeRemoveScript(
        { name: 'demo', directory: '/srv/demo', configFiles: ['/srv/demo/compose.yaml'] },
        {
          removeDirectory: true,
        },
      ),
    ).not.toContain('rm -rf');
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
