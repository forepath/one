import {
  addWebAuthnCredential,
  addWebAuthnCredentialFailure,
  addWebAuthnCredentialSuccess,
  adminClearWebAuthnSuccess,
  clearWebAuthnChallenge,
  loadWebAuthnCredentialsSuccess,
  removeWebAuthnCredentialSuccess,
  renameWebAuthnCredentialSuccess,
} from './authentication.actions';
import { authenticationReducer, initialAuthenticationState } from './authentication.reducer';

describe('authenticationReducer (security keys)', () => {
  const credential = (id: string, name = id) => ({
    id,
    name,
    deviceType: 'singleDevice' as const,
    backedUp: false,
    transports: ['usb'],
    createdAt: '2026-12-10T00:00:00.000Z',
    lastUsedAt: null,
  });
  const challenge = {
    code: 'STEP_UP_2FA_REQUIRED',
    method: 'webauthn' as const,
    methods: ['webauthn' as const],
    webauthn: null,
  };

  it('loads, adds, renames and removes credentials', () => {
    let state = authenticationReducer(
      initialAuthenticationState,
      loadWebAuthnCredentialsSuccess({ credentials: [credential('a')] }),
    );

    state = authenticationReducer(
      state,
      addWebAuthnCredentialSuccess({ message: 'Security key added.', credential: credential('b') }),
    );
    expect(state.webauthnCredentials.map((c) => c.id)).toEqual(['a', 'b']);
    expect(state.twoFactorSuccessMessage).toBe('Security key added.');

    state = authenticationReducer(state, renameWebAuthnCredentialSuccess({ credential: credential('a', 'Laptop') }));
    expect(state.webauthnCredentials[0].name).toBe('Laptop');

    state = authenticationReducer(
      state,
      removeWebAuthnCredentialSuccess({ message: 'Security key removed.', id: 'a' }),
    );
    expect(state.webauthnCredentials.map((c) => c.id)).toEqual(['b']);
  });

  it('keeps a step-up request as challenge (no error) and shows rejected proofs as errors', () => {
    let state = authenticationReducer(
      initialAuthenticationState,
      addWebAuthnCredential({ currentPassword: 'pw', name: 'Key' }),
    );

    expect(state.twoFactorLoading).toBe(true);

    state = authenticationReducer(state, addWebAuthnCredentialFailure({ error: 'required', challenge }));
    expect(state.twoFactorError).toBeNull();
    expect(state.webauthnChallenge).toBe(challenge);

    state = authenticationReducer(
      state,
      addWebAuthnCredentialFailure({ error: 'Invalid', challenge: { ...challenge, code: 'STEP_UP_2FA_INVALID' } }),
    );
    expect(state.twoFactorError).toBe('Invalid');

    state = authenticationReducer(state, clearWebAuthnChallenge());
    expect(state.webauthnChallenge).toBeNull();
  });

  it('marks a user without security keys after an admin reset', () => {
    const state = authenticationReducer(
      {
        ...initialAuthenticationState,
        users: [
          { id: 'u', email: 'u@example.com', role: 'user', webauthnEnabled: true, webauthnCredentialCount: 2 } as never,
        ],
      },
      adminClearWebAuthnSuccess({ message: 'ok', userId: 'u' }),
    );

    expect(state.users[0]).toMatchObject({ webauthnEnabled: false, webauthnCredentialCount: 0 });
  });
});
