import { PostalProviderError } from '@forepath/decabill/backend/util-contributor-host';
import { PingenError } from 'pingen2-sdk-js';

import { describePingenError, isRetryablePingenError } from './pingen-errors.utils';

describe('pingen-errors.utils', () => {
  it('describes Pingen errors without request data and classifies retries', () => {
    const unauthorized = new PingenError('auth', 401, { errors: [{ title: 'Unauthorized' }] });
    const invalid = new PingenError('bad', 422, { errors: [{ title: 'Validation', detail: 'file_url invalid' }] });
    const outage = new PingenError('down', 503);
    const networkStatus = new PingenError('network', 0);

    expect(describePingenError(unauthorized)).toMatch(/rejected the credentials/);
    expect(describePingenError(invalid)).toBe('Pingen request failed (status 422): Validation: file_url invalid');
    expect(isRetryablePingenError(unauthorized)).toBe(false);
    expect(isRetryablePingenError(invalid)).toBe(false);
    expect(isRetryablePingenError(outage)).toBe(true);
    expect(isRetryablePingenError(new PingenError('in progress', 409))).toBe(true);
    expect(isRetryablePingenError(networkStatus)).toBe(true);
    expect(isRetryablePingenError(new Error('fetch failed'))).toBe(true);
    expect(isRetryablePingenError(new PostalProviderError('config', false))).toBe(false);

    const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:443'), { code: 'ECONNREFUSED' });
    const network = new PingenError(
      'Pingen API GET failed unexpectedly.',
      0,
      Object.assign(new TypeError('fetch failed'), { cause: refused }),
    );

    expect(describePingenError(network)).toBe(
      'Pingen could not be reached: fetch failed / ECONNREFUSED: connect ECONNREFUSED 10.0.0.1:443',
    );
  });
});
