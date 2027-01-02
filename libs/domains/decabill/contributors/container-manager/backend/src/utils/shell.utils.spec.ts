import { base64, shellQuote } from './shell.utils';

describe('shell.utils', () => {
  it('keeps quotes of a value inside of the value', () => {
    expect(shellQuote(`it's $(reboot)`)).toBe(`'it'\\''s $(reboot)'`);
  });

  it('encodes texts with other letters', () => {
    expect(Buffer.from(base64('Zürich'), 'base64').toString('utf8')).toBe('Zürich');
  });
});
