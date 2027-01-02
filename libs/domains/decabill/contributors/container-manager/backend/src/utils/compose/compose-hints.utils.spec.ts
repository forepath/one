import { stackHints } from './compose-hints.utils';

describe('compose-hints.utils', () => {
  it('names what a swarm ignores', () => {
    expect(
      stackHints(`services:
  web: { build: ., container_name: x, volumes: ["data:/d", "nfs:/n", "/srv:/s:ro", { type: tmpfs, target: /t }] }
volumes:
  data: {}
  nfs: { driver_opts: { type: nfs } }
`),
    ).toEqual([
      { code: 'build_unsupported', service: 'web', value: 'build' },
      { code: 'ignored_option', service: 'web', value: 'container_name' },
    ]);
  });

  it('gives at most 200 hints, each once', () => {
    const many = `services:\n${Array.from({ length: 150 }, (_, i) => `  s${i}: { image: x, container_name: x, privileged: true }\n`).join('')}`;

    expect(stackHints(many)).toHaveLength(200);
  });
});
