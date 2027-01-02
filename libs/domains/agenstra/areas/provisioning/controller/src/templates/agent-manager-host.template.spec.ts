import { compactUserData } from '@forepath/shared/backend/util-cloud-providers';

import { createHostScript } from './agent-manager-host.template';

describe('createHostScript', () => {
  const script = createHostScript('echo agenstra-additional-user-data');

  it('installs gVisor after Docker without making it fatal', () => {
    const dockerReady = script.indexOf('Docker is not working properly');
    const gvisor = script.indexOf('if ( agenstra_prepare_gvisor ); then');

    expect(dockerReady).toBeGreaterThan(-1);
    expect(gvisor).toBeGreaterThan(dockerReady);
    expect(script).toContain('--platform=systrap');
    expect(script).toContain('environments use standard Docker (runc)');
    expect(script.indexOf('agenstra-manager-api')).toBeGreaterThan(gvisor);
  });

  it('prepares KVM and the sandboxed-kvm runtimes (optional, never fatal)', () => {
    expect(script).toContain('agenstra_gvisor_install || return 1\nif agenstra_kvm_install; then');
    expect(script).toContain('install --runtime="$AGENSTRA_GVISOR_KVM_RUNTIME" -- --platform=kvm');
    expect(script).toContain('--platform=kvm --network=host');
    expect(script).toContain('the sandboxed-kvm level stays unavailable');
  });

  it.each([
    ['Hetzner', 32 * 1024],
    ['DigitalOcean', 64 * 1024],
  ])('leaves 8 KiB for the configuration of the workspace within the limit of %s', (_provider, limit) => {
    expect(Buffer.byteLength(compactUserData(script, limit), 'utf-8')).toBeLessThan(limit - 8 * 1024);
  });

  it.each(['', '  '])('needs the configuration of the agent manager', (setup) => {
    expect(() => createHostScript(setup)).toThrow('Provisioning user data is missing');
  });
});
