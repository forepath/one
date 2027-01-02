import { generatePassword } from './passwords.utils';

describe('generatePassword', () => {
  it('draws 16 letters and digits', () => {
    const passwords = Array.from({ length: 50 }, () => generatePassword());

    expect(passwords.every((password) => /^[a-zA-Z0-9]{16}$/.test(password))).toBe(true);
    expect(new Set(passwords).size).toBe(50);
  });
});
