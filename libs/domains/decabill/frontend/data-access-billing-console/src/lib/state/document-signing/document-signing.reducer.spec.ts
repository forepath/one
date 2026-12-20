import type { DocumentSigningSession } from '../../types/document-signing.types';

import {
  clearDocumentSigningConfirmation,
  confirmDocumentSigning,
  confirmDocumentSigningFailure,
  confirmDocumentSigningSuccess,
  documentSigningActionFailure,
  documentSigningActionSuccess,
  loadDocumentSigningSessionFailure,
  loadDocumentSigningSessionSuccess,
  openDocumentSigning,
  requestDocumentSigningCodeSuccess,
  signDocument,
} from './document-signing.actions';
import {
  documentSigningReducer,
  type DocumentSigningState,
  initialDocumentSigningState,
} from './document-signing.reducer';

const target = { kind: 'customer', documentId: 'd1' } as const;
const confirmation = { confirmationToken: 'tok', expiresAt: '2030-01-01T00:00:00Z', method: 'step_up' as const };
const challenge = { code: 'STEP_UP_2FA_REQUIRED', method: 'totp' as const, methods: ['totp' as const], webauthn: null };

describe('documentSigningReducer', () => {
  it('opens a target with a fresh state', () => {
    const dirty = { ...initialDocumentSigningState, confirmation, error: 'x' };
    const state = documentSigningReducer(dirty, openDocumentSigning({ target }));

    expect(state).toEqual({ ...initialDocumentSigningState, target, loading: true });
  });

  it('stores the session and load failures', () => {
    const session = { documentId: 'd1' } as DocumentSigningSession;
    let state = documentSigningReducer(initialDocumentSigningState, loadDocumentSigningSessionSuccess({ session }));

    expect(state.session).toBe(session);
    state = documentSigningReducer(state, loadDocumentSigningSessionFailure({ error: 'gone', status: 404 }));
    expect(state.loadError).toBe('gone');
    expect(state.loadErrorStatus).toBe(404);
  });

  it('tracks sent codes', () => {
    const state = documentSigningReducer(
      initialDocumentSigningState,
      requestDocumentSigningCodeSuccess({ response: { message: 'sent', expiresAt: 'later' } }),
    );

    expect(state.codeSent).toBe(true);
    expect(state.codeExpiresAt).toBe('later');
    expect(state.message).toBe('sent');
  });

  it('treats a second-factor request as a prompt, a rejected factor as an error', () => {
    let state = documentSigningReducer(initialDocumentSigningState, confirmDocumentSigning({ target, dto: {} }));

    expect(state.confirming).toBe(true);
    state = documentSigningReducer(
      state,
      confirmDocumentSigningFailure({ error: 'need 2fa', secondFactorChallenge: challenge }),
    );
    expect(state.error).toBeNull();
    expect(state.secondFactorChallenge).toBe(challenge);

    const invalid = { ...challenge, code: 'STEP_UP_2FA_INVALID' };

    state = documentSigningReducer(
      state,
      confirmDocumentSigningFailure({ error: 'wrong', secondFactorChallenge: invalid }),
    );
    expect(state.error).toBe('wrong');

    state = documentSigningReducer(state, confirmDocumentSigningSuccess({ confirmation }));
    expect(state.confirmation).toBe(confirmation);
    expect(state.secondFactorChallenge).toBeNull();
  });

  it('consumes the confirmation on success and drops a rejected one', () => {
    let state: DocumentSigningState = { ...initialDocumentSigningState, confirmation };

    state = documentSigningReducer(
      state,
      signDocument({ target, dto: { confirmationToken: 'tok', timeZone: 'UTC', consent: true } }),
    );
    expect(state.submitting).toBe(true);

    const kept = documentSigningReducer(state, documentSigningActionFailure({ error: 'Field f1 is required' }));

    expect(kept.confirmation).toBe(confirmation);

    const rejected = documentSigningReducer(
      state,
      documentSigningActionFailure({
        error: 'The signing confirmation is invalid or has expired. Please confirm again.',
      }),
    );

    expect(rejected.confirmation).toBeNull();

    const done = documentSigningReducer(
      state,
      documentSigningActionSuccess({
        target,
        outcome: 'signed',
        result: { documentId: 'd1', partyId: 'p1', partyStatus: 'signed', documentStatus: 'in_progress' },
      }),
    );

    expect(done.outcome).toBe('signed');
    expect(done.confirmation).toBeNull();
    expect(done.submitting).toBe(false);
  });

  it('clears the confirmation', () => {
    const state = documentSigningReducer(
      { ...initialDocumentSigningState, confirmation, secondFactorChallenge: challenge },
      clearDocumentSigningConfirmation(),
    );

    expect(state.confirmation).toBeNull();
    expect(state.secondFactorChallenge).toBeNull();
  });
});
