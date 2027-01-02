import { isComposeProjectName, isSafeHostPath, parseComposeLsEntry } from './compose-projects.utils';

describe('compose-projects.utils', () => {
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
});
