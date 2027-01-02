import { ownedStackDeployScript } from './owned-stack-scripts.utils';

describe('owned-stack-scripts.utils', () => {
  it('creates networks of add-ons, waits for those of other stacks, and only uses the helper when it is needed', () => {
    const options = { configs: [], noNewPrivileges: [], networks: ['decabill-swarm-x', 'as-pg_default'], mtu: 1400 };
    const script = ownedStackDeployScript('as-shop', [], options);

    expect(script).toContain(
      "docker network create --driver overlay --attachable --opt com.docker.network.driver.mtu=1400 'decabill-swarm-x'",
    );
    expect(script).not.toContain(
      "create --driver overlay --attachable --opt com.docker.network.driver.mtu=1400 'as-pg",
    );
    expect(script).toContain('exit 46');
    expect(script).not.toContain('python3');
    expect(ownedStackDeployScript('as-shop', [], { ...options, noNewPrivileges: ['as-shop_a'] })).toContain('python3');
    expect(
      ownedStackDeployScript('as-shop', [], { ...options, owner: { module: 'application-store', ref: 'i1' } }),
    ).toContain("--label 'io.decabill.owner=application-store' --label 'io.decabill.owner-ref=i1' 'decabill-swarm-x'");
  });

  it('deploys a stack once at a time and tidies up after a deployment that was killed', () => {
    const script = ownedStackDeployScript('as-shop', [], { configs: [], noNewPrivileges: [], networks: [], mtu: null });
    const at = (text: string) => script.indexOf(text);

    expect(at('flock -n 9')).toBeGreaterThan(at('exec 9>/run/dcb-stack-as-shop.lock'));
    expect(at('/dcb-stack.as-shop.*')).toBeGreaterThan(at('flock -n 9'));
    expect(at('mktemp -d')).toBeGreaterThan(at('/dcb-stack.as-shop.*'));
  });

  it('asks for a docker command that knows the setting, and removes a new stack that runs without it', () => {
    const script = ownedStackDeployScript('as-shop', [], {
      configs: [],
      noNewPrivileges: ['as-shop_a'],
      networks: [],
      mtu: null,
    });

    expect(script.indexOf('.Client.APIVersion')).toBeLessThan(script.indexOf('stack deploy'));
    expect(script.indexOf('_dcb_had=')).toBeLessThan(script.indexOf('_dcb_through stack deploy'));
    expect(script).toContain(`[ -n "$_dcb_had" ] || docker stack rm 'as-shop'`);
  });
});
