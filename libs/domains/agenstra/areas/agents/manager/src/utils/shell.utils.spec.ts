import { escapeForShell } from './shell.utils';

describe('escapeForShell', () => {
  it.each([
    ['simple', "'simple'"],
    ['', "''"],
    ["it's", "'it'\\''s'"],
    ["'a' 'b'", "''\\''a'\\'' '\\''b'\\'''"],
    ['$(id); `id`', "'$(id); `id`'"],
  ])('makes one argument of %p', (text, expected) => {
    expect(escapeForShell(text)).toBe(expected);
  });
});
