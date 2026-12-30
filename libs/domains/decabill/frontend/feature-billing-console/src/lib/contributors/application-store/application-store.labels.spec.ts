import { appCategoryLabel, appCategoryLabels, appCategoryOptions, appImageNotice } from './application-store.labels';

describe('application store labels', () => {
  const labels = appCategoryLabels();

  it('names known categories and falls back to the id of unknown ones', () => {
    expect(appCategoryLabel(labels, 'project-management')).toBe('Project management');
    expect(appCategoryLabel(labels, 'homebrew')).toBe('homebrew');
    expect(appCategoryLabel(labels, 'constructor')).toBe('constructor');
  });

  it('lists every category once, sorted by name', () => {
    const options = appCategoryOptions(
      [{ categories: ['website', 'cms'] }, { categories: ['cms', 'ai'] }, { categories: [] }],
      labels,
    );

    expect(options).toEqual([
      { id: 'ai', label: 'AI' },
      { id: 'cms', label: 'Content management' },
      { id: 'website', label: 'Websites' },
    ]);
  });

  it('names the distributor of an image as responsible for it', () => {
    expect(appImageNotice()).toContain('distributor of each image is responsible');
  });
});
