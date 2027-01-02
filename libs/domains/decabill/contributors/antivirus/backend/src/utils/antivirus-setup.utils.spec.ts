import { resolveAntivirusMirrorUrl } from './antivirus-setup.utils';

describe('resolveAntivirusMirrorUrl', () => {
  it('returns addresses that are safe in the install script', () => {
    expect(resolveAntivirusMirrorUrl(' https://mirror.example.com:8443/clamav/ ')).toBe(
      'https://mirror.example.com:8443/clamav/',
    );
  });

  it.each([
    undefined,
    '',
    'http://mirror.example.com',
    'https://user:pass@mirror.example.com',
    "https://mirror.example.com/'; id",
    'https://mirror.example.com/?a=1',
    `https://mirror.example.com/${'a'.repeat(512)}`,
  ])('refuses %s', (value) => {
    expect(resolveAntivirusMirrorUrl(value)).toBeNull();
  });
});
