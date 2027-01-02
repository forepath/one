import { defineUiContributionType, listContributions } from './ui-contribution.utils';

describe('contribution types', () => {
  const tab = defineUiContributionType<string>('test.tab');
  const step = defineUiContributionType<number>('test.step');

  it('only list what belongs to them, in order', () => {
    const ui = { contributes: [tab('b'), step(1), tab('a')] };

    expect(listContributions(ui, tab)).toEqual(['b', 'a']);
    expect(listContributions(ui, step)).toEqual([1]);
    expect(listContributions({}, tab)).toEqual([]);
  });
});
