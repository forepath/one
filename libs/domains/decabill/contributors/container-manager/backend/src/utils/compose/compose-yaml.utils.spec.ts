import { ComposeDocumentError } from './compose-document-error.utils';
import { setsOwnershipLabel } from './compose-labels.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';
import { parseComposeDocument, readComposeYaml } from './compose-yaml.utils';

const many = (count: number, line: (index: number) => string) => Array.from({ length: count }, (_, i) => line(i));

describe('compose-yaml.utils', () => {
  it('resolves references and merges and keeps comments', () => {
    const text = 'x: &a { p: 1 }\ny: &b { q: 2 }\nz:\n  <<: *a\n  <<: *b # both\n';

    expect(readComposeYaml(text)).toMatchObject({ z: { p: 1, q: 2 } });
    expect(readComposeYaml(text)).toBe(readComposeYaml(text));
    expect(parseComposeDocument(text).toString()).toContain('# both');
  });

  it.each(['a: 1\na: 2', '{ a: 1, a: 2 }', 'services: [', `a: ${'['.repeat(20_000)}`])('refuses %.20s', (text) => {
    expect(() => readComposeYaml(text)).toThrow(ComposeDocumentError);
  });

  it('reads thousands of keys without comparing each with all others', () => {
    const text = many(12_000, (i) => `k${i}: 1`).join('\n');
    const start = performance.now();

    expect(Object.keys(readComposeYaml(text) as object)).toHaveLength(12_000);
    // The parser alone needs more than six seconds.
    expect(performance.now() - start).toBeLessThan(4_000);
  });

  it('refuses files with too many references, also when looking for reserved labels', () => {
    const text = `${many(300, (i) => `k${i}: &a${i} 1`).join('\n')}\nx: [${many(300, (i) => `*a${i}`).join(', ')}]\n`;

    expect(() => readComposeYaml(text)).toThrow(ComposeTooComplexError);
    expect(() => setsOwnershipLabel(text)).toThrow(ComposeTooComplexError);
    expect(setsOwnershipLabel('services: [')).toBe(false);
  });

  it.each([
    ['tags', 'a: ' + '!x '.repeat(43_000)],
    ['anchors', 'a: ' + '&a '.repeat(43_000)],
    ['empty tags', 'a: ' + '! '.repeat(60_000)],
    ['tags on lines of their own', 'a:\n' + ' !x\n'.repeat(30_000)],
  ])('refuses thousands of %s without parsing them', (_name, text) => {
    const start = performance.now();

    expect(() => readComposeYaml(text)).toThrow(ComposeTooComplexError);
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('does not take shell commands for tags or anchors', () => {
    const text = `a: |\n${many(2_000, () => '  make && test a!=b || curl "x?a=1&b=2" 2>&1 &\n').join('')}`;

    expect(readComposeYaml(text)).toHaveProperty('a');
  });

  it('refuses files that are too large, or become it with their references', () => {
    expect(() => readComposeYaml('#'.repeat(128 * 1024 + 1))).toThrow(ComposeTooLargeError);

    const refs = many(99, (i) => `k${i}: *a`).join('\n');

    expect(() => readComposeYaml(`x: &a [${'a,'.repeat(5_000)}]\n${refs}`)).toThrow(ComposeTooComplexError);
    expect(() => readComposeYaml(`x: &a ${'a'.repeat(100_000)}\n${refs}`)).toThrow(ComposeTooComplexError);
    // Without references the largest file is fine.
    expect(readComposeYaml(`a: [${'a,'.repeat(65_000)}]`)).toHaveProperty('a');
  });
});
