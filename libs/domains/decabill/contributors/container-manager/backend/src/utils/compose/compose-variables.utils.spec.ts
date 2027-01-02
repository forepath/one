import { readComposeStorage } from './compose-storage.utils';
import { resolveVariables } from './compose-variables.utils';

describe('compose-variables.utils', () => {
  it('reads variables as Docker does', () => {
    const env = new Map([
      ['A', 'x'],
      ['E', ''],
    ]);

    expect(resolveVariables('$A-${A}-${B:-d}-${E-d}-${E:-${A}}-${A:+y}-$$A', env)).toBe('x-x-d--x-y-$A');
    expect(() => resolveVariables('${B:?no}', env)).toThrow('required');
    expect(() => resolveVariables('${', env)).toThrow('Invalid variable');
    expect(
      readComposeStorage('services: { a: { volumes: ["${SRC}:/d"], deploy: { replicas: "${N}" } } }', [
        ['SRC', '/srv/a'],
        ['N', '3'],
      ]),
    ).toMatchObject({
      services: [{ replicas: 3, mounts: [{ kind: 'bind', path: '/srv/a' }] }],
      problems: [{ code: 'replicas', value: '3' }],
    });
  });
});
