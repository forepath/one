import { splitSections } from './update-manager-sections.utils';

describe('splitSections', () => {
  it('splits sections and keeps marker arguments', () => {
    const sections = splitSections('x\n@@a\n1\n@@dnf-exit 100\n@@a\n2');

    expect(sections.get('a')).toEqual(['1', '2']);
    expect(sections.has('dnf-exit:100')).toBe(true);
    expect(sections.has('x')).toBe(false);
  });
});
