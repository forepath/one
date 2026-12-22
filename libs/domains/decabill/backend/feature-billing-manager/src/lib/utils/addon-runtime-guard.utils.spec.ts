import {
  findDependentModules,
  findMissingRequiredModules,
  moduleKeyOfAddon,
  normalizeRequiredModuleKeys,
  sortByModuleDependencies,
} from './addon-runtime-guard.utils';

const REQUIRED: Record<string, string[]> = {
  interconnect: ['network-manager'],
  'network-manager': [],
  chain: ['interconnect'],
  'cycle-a': ['cycle-b'],
  'cycle-b': ['cycle-a'],
};
const requiredOf = (key: string): string[] => REQUIRED[key] ?? [];

describe('addon-runtime-guard.utils', () => {
  it('normalizes required module keys', () => {
    expect(
      normalizeRequiredModuleKeys(
        [
          { moduleKey: ' network-manager ' },
          { moduleKey: 'network-manager' },
          { moduleKey: '' },
          { moduleKey: 'self' },
          'x',
          null,
        ],
        'self',
      ),
    ).toEqual(['network-manager']);
    expect(normalizeRequiredModuleKeys(undefined)).toEqual([]);
  });

  it('finds missing required modules', () => {
    expect(findMissingRequiredModules('interconnect', ['interconnect'], requiredOf)).toEqual(['network-manager']);
    expect(findMissingRequiredModules('interconnect', ['network-manager', 'interconnect'], requiredOf)).toEqual([]);
  });

  it('finds dependents only when nothing else provides the module', () => {
    expect(findDependentModules('network-manager', ['interconnect'], requiredOf)).toEqual(['interconnect']);
    expect(findDependentModules('network-manager', ['interconnect', 'network-manager'], requiredOf)).toEqual([]);
    expect(findDependentModules('network-manager', ['antivirus'], requiredOf)).toEqual([]);
  });

  it('sorts required modules first and keeps the order of independent entries', () => {
    const entries = ['script-a', 'interconnect', 'chain', 'antivirus', 'network-manager'];

    expect(
      sortByModuleDependencies(entries, (entry) => (entry.startsWith('script') ? null : entry), requiredOf),
    ).toEqual(['script-a', 'antivirus', 'network-manager', 'interconnect', 'chain']);
  });

  it('ignores requirements that are not part of the list and keeps cycles in the given order', () => {
    expect(sortByModuleDependencies(['interconnect', 'antivirus'], (entry) => entry, requiredOf)).toEqual([
      'interconnect',
      'antivirus',
    ]);
    expect(sortByModuleDependencies(['cycle-a', 'cycle-b'], (entry) => entry, requiredOf)).toEqual([
      'cycle-a',
      'cycle-b',
    ]);
  });

  it('reads module keys of module add-ons only', () => {
    expect(moduleKeyOfAddon({ implementationType: 'module', moduleKey: ' interconnect ' })).toBe('interconnect');
    expect(moduleKeyOfAddon({ implementationType: 'script', moduleKey: 'interconnect' })).toBeNull();
    expect(moduleKeyOfAddon(null)).toBeNull();
  });
});
