import { mergeSettingsLabels } from './settings-labels.utils';

describe('mergeSettingsLabels', () => {
  const uis = [
    {},
    { labels: { settings: { LIMIT: { title: 'Limit' } }, settingCategories: { sample: { label: 'Sample' } } } },
  ];

  it('adds the words of areas and contributors', () => {
    const categoryFallback = () => undefined;

    expect(
      mergeSettingsLabels({ categories: { mail: { label: 'Mail' } }, settings: {}, categoryFallback }, uis),
    ).toEqual({
      categories: { mail: { label: 'Mail' }, sample: { label: 'Sample' } },
      settings: { LIMIT: { title: 'Limit' } },
      categoryFallback,
    });
  });

  it('prefers the words of the application', () => {
    const settings = { LIMIT: { title: 'Own' } };

    expect(mergeSettingsLabels({ categories: {}, settings }, uis).settings).toEqual(settings);
  });
});
