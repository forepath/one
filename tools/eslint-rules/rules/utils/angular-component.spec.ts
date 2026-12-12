import { isBlankContent, pointsAtOwnFile } from './angular-component';

describe('isBlankContent', () => {
  it.each([
    ['', 'html'],
    ['  \n\t', 'html'],
    ['<!-- only a comment -->\n', 'html'],
    ['<!-<!-- nested -->- -->', 'html'],
    ['// line\n/* block */\n', 'style'],
    ['/* a *//* b */', 'style'],
  ] as const)('treats %j as blank (%s)', (content, kind) => {
    expect(isBlankContent(content, kind)).toBe(true);
  });

  it.each([
    ['<p>x</p>', 'html'],
    ['<!-- c --><ng-content />', 'html'],
    [':host { display: block; }', 'style'],
    ["@use '../shared/order-wizard';", 'style'],
    ['.a { background: url(//cdn.example/x.png); }', 'style'],
  ] as const)('treats %j as content (%s)', (content, kind) => {
    expect(isBlankContent(content, kind)).toBe(false);
  });
});

describe('pointsAtOwnFile', () => {
  it('accepts the own file with or without ./ and rejects other paths', () => {
    expect(pointsAtOwnFile('./a.component.html', 'a.component.html')).toBe(true);
    expect(pointsAtOwnFile('a.component.html', 'a.component.html')).toBe(true);
    expect(pointsAtOwnFile('../a/a.component.html', 'a.component.html')).toBe(false);
    expect(pointsAtOwnFile('./b.component.html', 'a.component.html')).toBe(false);
  });
});
