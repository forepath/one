import {
  ACCESS_TOKEN_TTL_SECONDS,
  CSRF_HEADER_NAME,
  CSRF_INVALID_CODE,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME_INSECURE,
  SESSION_REFRESH_INVALID_CODE,
  SESSION_TRANSPORT_BODY,
  SESSION_TRANSPORT_HEADER_NAME,
  STEP_UP_REQUIRED_CODE,
} from './session-transport.constants';

describe('session transport constants (wire contract)', () => {
  it('keeps the cookie names stable and host-pinned', () => {
    expect(REFRESH_COOKIE_NAME).toBe('__Host-fp_session');
    expect(REFRESH_COOKIE_NAME.startsWith('__Host-')).toBe(true);
    expect(REFRESH_COOKIE_NAME_INSECURE).toBe('fp_session');
  });

  it('keeps header names, codes and token lifetime stable', () => {
    expect(CSRF_HEADER_NAME).toBe('X-CSRF-Token');
    expect(SESSION_TRANSPORT_HEADER_NAME).toBe('X-Session-Transport');
    expect(SESSION_TRANSPORT_BODY).toBe('body');
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(new Set([SESSION_REFRESH_INVALID_CODE, CSRF_INVALID_CODE, STEP_UP_REQUIRED_CODE]).size).toBe(3);
  });
});
