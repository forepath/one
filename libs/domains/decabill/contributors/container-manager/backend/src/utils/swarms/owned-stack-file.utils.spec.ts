import { parse } from 'yaml';

import { ownedStackFile } from './owned-stack-file.utils';

const file = (text: string, env: Array<[string, string]> = []) => ownedStackFile(text, env, 'as-shop', 1024 * 1024);

describe('owned-stack-file.utils', () => {
  const text = (content: string) =>
    `services: { a: { image: b } }\nconfigs: { conf: { content: ${JSON.stringify(content)} } }\n`;

  it('gives a config a name that changes with its content and the values in it', () => {
    const [one, two, three] = [
      file(text('x=${A}'), [['A', '1']]),
      file(text('x=${A}'), [['A', '2']]),
      file(text('x=${A}'), [['A', '1']]),
    ];

    expect(one.configs).toEqual([{ name: expect.any(String), content: 'x=1' }]);
    expect(one.configs[0]?.name).not.toBe(two.configs[0]?.name);
    expect(one.configs).toEqual(three.configs);
    expect(one.composeYaml).not.toContain('content');
    expect(file(text('cost $$5')).configs[0]?.content).toBe('cost $5');
  });

  it('lists the services that must not gain privileges and refuses what would get lost', () => {
    const owned = file('services: { a: { image: b, security_opt: ["no-new-privileges:true"] }, c: { image: d } }');

    expect(owned.noNewPrivileges).toEqual(['as-shop_a']);
    expect(parse(owned.composeYaml).services.a.security_opt).toBeUndefined();
    expect(() => file('services: { a: { image: b, security_opt: ["seccomp:x"] } }')).toThrow('seccomp:x');
    expect(() => file('services: { a: { image: b } }\nconfigs: { c: { external: true } }')).toThrow('no content');
  });
});
