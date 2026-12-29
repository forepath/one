import { WEB_COMPOSE, webManifest } from './__fixtures__';
import { composeVariables, isInstallable, lintTemplateVersion } from './lint';
import { parseManifest } from './manifest';

describe('lint', () => {
  const lint = (compose: string, trusted = false, manifest = webManifest()) =>
    lintTemplateVersion(compose, manifest, { trusted, license: 'MIT' });

  it('accepts a clean template (digest warnings only)', () => {
    const issues = lint(WEB_COMPOSE);

    expect(isInstallable(issues)).toBe(true);
    expect(issues.every((issue) => issue.rule === 'image-digest')).toBe(true);
  });

  it('refuses dangerous or unsupported compose features', () => {
    const issues = lint(`
services:
  web:
    image: nginx:latest
    privileged: true
    network_mode: host
    pid: host
    cap_add: [SYS_ADMIN]
    ports: ["80:80"]
    container_name: web
    labels: { traefik.enable: "true" }
    volumes:
      - /etc:/host-etc
      - /var/run/docker.sock:/var/run/docker.sock
      - undeclared:/data
    env_file: [other.env]
    environment:
      X: \${SECRET_FROM_HOST}
  db:
    image: postgres:16
    build: .
volumes:
  vol: { driver_opts: { type: none, o: bind, device: /srv } }
networks:
  outside: { external: true }
include: [other.yaml]
`);
    const rules = new Set(issues.filter((issue) => issue.severity === 'error').map((issue) => issue.rule));

    for (const rule of [
      'unpinned-image',
      'privileged',
      'host-network',
      'host-namespace',
      'capabilities',
      'ports',
      'compose',
      'reserved-label',
      'host-path',
      'docker-socket',
      'volumes',
      'env-file',
      'undeclared-variable',
      'networks',
    ]) {
      expect(rules).toContain(rule);
    }
  });

  it('applies exceptions of trusted repositories only', () => {
    const manifest = parseManifest(`
apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: runner
version: 1.0.0
appVersion: "1"
exceptions:
  - { rule: docker-socket, service: agent, reason: "Starts sandboxed worker containers on the host" }
`);
    const compose = `
services:
  agent:
    image: ghcr.io/acme/agent:1.0
    volumes: ["/var/run/docker.sock:/var/run/docker.sock"]
`;

    expect(isInstallable(lint(compose, true, manifest))).toBe(true);
    expect(isInstallable(lint(compose, false, manifest))).toBe(false);
  });

  it.each(['OSL-3.0', 'PHP-3.01', 'Python-2.0'])('accepts the OSI-approved licence %s', (license) => {
    expect(isInstallable(lintTemplateVersion(WEB_COMPOSE, webManifest(), { trusted: false, license }))).toBe(true);
  });

  it('refuses unknown licences and bad expressions', () => {
    expect(
      isInstallable(lintTemplateVersion(WEB_COMPOSE, webManifest(), { trusted: false, license: 'SSPL-1.0' })),
    ).toBe(false);

    const manifest = parseManifest(`
apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: bad
version: 1.0.0
appVersion: "1"
env:
  - { key: A, value: "\${process.env.HOME}" }
  - { key: B, value: "\${http.nope.fqdn}" }
`);
    const issues = lint('services:\n  a:\n    image: busybox:1.36\n', false, manifest);

    expect(issues.filter((issue) => issue.rule === 'expression')).toHaveLength(2);
  });

  it('refuses variables in keys that the policy checks need to read literally', () => {
    const manifest = parseManifest(`
apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: sneaky
version: 1.0.0
appVersion: "1"
env:
  - { key: P, default: "" }
  - { key: GREETING, default: hello }
`);
    const issues = lint(
      `
services:
  a:
    image: busybox:1.36
    privileged: \${P:-true}
    pid: "\${P:-host}"
    volumes:
      - { type: "\${P:-bind}", source: /, target: /host }
    environment:
      GREETING: \${GREETING}
    command: ["echo", "\${GREETING}"]
  b:
    image: busybox:1.36
    volumes_from: ["container:other-db-1"]
`,
      false,
      manifest,
    );
    const interpolation = issues.filter((issue) => issue.rule === 'interpolation').map((issue) => issue.message);

    expect(interpolation).toHaveLength(3);
    expect(interpolation.join(' ')).toContain('services.a.privileged');
    expect(interpolation.join(' ')).not.toMatch(/services\.a\.(environment|command)/);
    expect(issues.some((issue) => issue.service === 'b' && issue.message.includes('volumes_from'))).toBe(true);
  });

  it('finds compose variables but not escaped dollars', () => {
    expect(composeVariables('a $A ${B} ${C:-x} $$D $${E}')).toEqual(['A', 'B', 'C']);
  });
});
