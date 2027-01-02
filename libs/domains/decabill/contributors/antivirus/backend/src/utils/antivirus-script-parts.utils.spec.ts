import { assertAntivirusId } from './antivirus-script-parts.utils';

describe('assertAntivirusId', () => {
  it('only lets ids into a script', () => {
    expect(() => assertAntivirusId('3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f')).not.toThrow();

    for (const value of ['', '../../etc/passwd', "3f2b8c1a-5d4e-4f6a-9b7c-1a2b3c4d5e6f'; id"])
      expect(() => assertAntivirusId(value)).toThrow('Invalid id');
  });
});
