import { shellQuote } from './shell.utils';

describe('shell.utils', () => {
  it('keeps quotes of a value inside of the value', () => {
    expect(shellQuote(`it's $(reboot)`)).toBe(`'it'\\''s $(reboot)'`);
  });
});
