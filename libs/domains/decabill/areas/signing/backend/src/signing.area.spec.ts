import { FILES_API } from '@decabill/files-api';
import { SIGNING_API } from '@decabill/signing-api';

import { SIGNING_SETTINGS } from './constants/signing.settings';
import signing from './signing.area';

describe('the area for signing', () => {
  const env = { ...process.env };

  afterAll(() => {
    process.env = env;
  });

  it('needs the register of files and offers signatures', () => {
    expect(signing.key).toBe('signing');
    expect(signing.requires).toEqual([FILES_API]);
    expect(signing.provides).toEqual([expect.objectContaining({ token: SIGNING_API })]);
  });

  it.each([
    [undefined, 365],
    ['', 365],
    ['12.5', 365],
    ['-3', 365],
    ['7', 7],
    ['400', 400],
  ])('reads "%s" as %i days until the seal key is replaced', (value, days) => {
    if (value === undefined) delete process.env.DOCUMENT_PLATFORM_KEY_ROTATION_DAYS;
    else process.env.DOCUMENT_PLATFORM_KEY_ROTATION_DAYS = value;

    expect(SIGNING_SETTINGS.values.platformKeyRotationDays).toBe(days);
  });
});
