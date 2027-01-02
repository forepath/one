import { extractJiraDescription, mapJiraPriority } from './jira-issue.utils';

describe('jira-issue.utils', () => {
  it('turns every kind of description into Markdown', () => {
    expect(extractJiraDescription(null)).toBeNull();
    expect(extractJiraDescription('  ')).toBeNull();
    expect(extractJiraDescription(' plain ')).toBe('plain');
    expect(extractJiraDescription('h1. Title')).toBe('# Title');
    expect(
      extractJiraDescription({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }],
      }),
    ).toBe('Hi');
    expect(extractJiraDescription({ other: 1 })).toBe('{"other":1}');
  });

  it.each([
    ['Highest', 'critical'],
    ['Blocker', 'critical'],
    ['High', 'high'],
    ['Medium', 'medium'],
    ['Low', 'low'],
    ['Minor', 'low'],
    [undefined, 'medium'],
  ])('maps the priority %s to %s', (name, expected) => {
    expect(mapJiraPriority({ priority: name ? { name } : undefined })).toBe(expected);
  });
});
