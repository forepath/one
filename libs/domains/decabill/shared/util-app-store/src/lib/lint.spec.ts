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

  describe('ways around the rules', () => {
    const problems = (service: string, rest = '') =>
      lint(`services:\n  web: { image: "nginx:1.27", ${service} }\n${rest}`)
        .filter((issue) => issue.severity === 'error')
        .map((issue) => issue.message);

    it.each([
      'privileged: "true"',
      'privileged: yes',
      'privileged: "${A}"',
      'use_api_socket: true',
      'post_start: [{ command: "id", privileged: true, user: root }]',
      'pre_stop: [{ command: "id" }]',
      'provider: { type: x }',
      'develop: {}',
      'credential_spec: { file: x }',
      'label_file: x',
      'extends: { file: other.yaml, service: a }',
      'volumes_from: ["container:other"]',
      'external_links: [other]',
      'cgroup: host',
      'cgroup_parent: /',
      'userns_mode: host',
      'uts: host',
      'pid: "container:other"',
      'ipc: "container:other"',
      'ipc: host',
      'network_mode: "container:other"',
      'network_mode: decabill-ingress',
      'gpus: all',
      'devices: ["/dev/sda:/dev/sda"]',
      'deploy: { resources: { reservations: { generic_resources: [{ discrete_resource_spec: { kind: gpu, value: 1 } }] } } }',
      'cap_add: "SYS_ADMIN"',
      'security_opt: ["seccomp:unconfined"]',
      'security_opt: "apparmor=unconfined"',
      'volumes: [{ type: npipe, source: a, target: /b }]',
      'volumes: [{ type: bind, source: /etc, target: /b }]',
      'env_file: [{ path: /etc/passwd, format: raw }]',
      'networks: { decabill-ingress: { aliases: [x] } }',
    ])('%s', (service) => {
      expect(problems(service)).not.toEqual([]);
    });

    it.each([
      ['networks: { decabill-ingress: {} }', 'reserved'],
      ['networks: { decabill-web: {} }', 'reserved'],
      ['networks: { dep-x: {} }', 'reserved'],
      ['networks: { ext-1: {} }', 'reserved'],
      ['networks: { a: { external: true, name: decabill-swarm-web-1 } }', 'network a'],
      ['networks: { a: { name: decabill-ingress } }', 'network a'],
      ['networks: { a: { driver: macvlan, driver_opts: { parent: eth0 } } }', 'network a'],
      ['networks: { a: { driver: host } }', 'network a'],
      ['volumes: { a: { driver: local, driver_opts: { type: none, o: bind, device: / } } }', 'volume a'],
      ['volumes: { a: { driver: sshfs } }', 'volume a'],
      ['secrets: { a: { file: /etc/shadow } }', 'secrets a'],
      ['configs: { a: { environment: HOST_SECRET } }', 'HOST_SECRET'],
    ])('%s', (rest, text) => {
      expect(problems('init: true', rest).join()).toContain(text);
    });

    it('names of other applications, with anchors and merge keys as well', () => {
      expect(problems('networks: { a: { aliases: [as-victim-web] } }', 'networks: { a: {} }').join()).toContain(
        'as-victim-web',
      );
      expect(problems('<<: { privileged: true }')).toContain('privileged containers are not allowed');
      expect(
        lint('x-a: &a { privileged: "true" }\nservices:\n  web: { <<: *a, image: "nginx:1.27" }\n').map(
          ({ rule }) => rule,
        ),
      ).toContain('privileged');
    });

    it.each([
      ['networks: { a: { aliases: [AS-victim-web] } }', 'alias AS-victim-web'],
      ['networks: { a: { aliases: " as-victim-web" } }', 'as-victim-web'],
      ['networks: { a: { aliases: ["{{.Node.Hostname}}"] } }', 'templates are not supported'],
      ['hostname: as-victim-web', 'hostname as-victim-web'],
      ['hostname: As-victim-web', 'hostname As-victim-web'],
      ['hostname: decabill-web-gateway', 'hostname decabill-web-gateway'],
      ['hostname: "{{.Task.Name}}"', 'templates are not supported'],
      ['hostname: "${SECRET}"', 'variables are only allowed'],
      ['domainname: as-victim-web', 'domainname as-victim-web'],
      ['container_name: as-victim-web', 'container_name as-victim-web'],
      ['extra_hosts: { as-victim-web: 10.0.0.1 }', 'extra_hosts as-victim-web'],
      ['extra_hosts: ["As-victim-web:10.0.0.1"]', 'extra_hosts As-victim-web'],
      ['extra_hosts: ["as-victim-web=10.0.0.1"]', 'extra_hosts as-victim-web'],
      ['links: ["db:as-victim-web"]', 'links are not supported'],
      ['external_links: ["x:as-victim-web"]', 'external links are not supported'],
    ])('names of other applications: %s', (service, text) => {
      expect(problems(service, 'networks: { a: {} }').join()).toContain(text);
    });

    it.each(['as-victim-web', 'AS-victim-web', 'decabill-web-gateway'])('a service named %s', (name) => {
      expect(
        lint(`services:\n  ${name}: { image: "nginx:1.27" }\n`)
          .filter(({ severity }) => severity === 'error')
          .map(({ message }) => message)
          .join(),
      ).toContain(`service ${name}`);
    });

    it('networks of Decabill in upper case', () => {
      expect(problems('init: true', 'networks: { DEP-x: {} }').join()).toContain('reserved');
    });

    it.each([
      ['{ driver: syslog, options: { syslog-address: "tcp://203.0.113.5:514" } }', 'logging driver syslog'],
      ['{ driver: fluentd }', 'logging driver fluentd'],
      ['{ driver: JSON-FILE }', 'logging driver JSON-FILE'],
      ['{ driver: json-file, options: { syslog-address: x } }', 'logging option syslog-address'],
      ['{ options: [max-size] }', 'logging.options must be a mapping'],
      ['{ driver: local, more: 1 }', 'logging.more'],
      ['syslog', 'logging must be a mapping'],
    ])('logs that leave the server: %s', (logging, text) => {
      const compose = `services:\n  web: { image: "nginx:1.27", logging: ${logging} }\n`;

      expect(problems(`logging: ${logging}`).join()).toContain(text);
      expect(lint(compose, true).some(({ rule }) => rule === 'logging')).toBe(false);
    });

    it.each(['json-file', 'local', 'none', 'journald'])('logs on the server: %s', (driver) => {
      expect(problems(`logging: { driver: ${driver}, options: { tag: web } }`).join()).not.toContain('logging');
    });

    it('what templates need stays allowed', () => {
      expect(
        problems(
          'privileged: false, security_opt: ["no-new-privileges:true"], pid: "service:db", ipc: shareable, networks: [back], init: true',
          '  db: { image: "postgres:16" }\nnetworks: { back: { driver: bridge, internal: true } }\nvolumes: { db_data: {} }',
        ),
      ).toEqual([]);
    });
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
