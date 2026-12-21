import { createReducer, on } from '@ngrx/store';

import type { SecondFactorChallenge } from '../../services/second-factor';
import type {
  PersonalAccessTokenResponseDto,
  PersonalAccessTokenScopeDto,
} from '../../types/personal-access-token.types';

import {
  clearPersonalAccessTokenSecondFactor,
  clearCreatedPersonalAccessTokenPlaintext,
  clearPersonalAccessTokensError,
  createPersonalAccessToken,
  createPersonalAccessTokenFailure,
  createPersonalAccessTokenSuccess,
  loadPersonalAccessTokenScopes,
  loadPersonalAccessTokenScopesFailure,
  loadPersonalAccessTokenScopesSuccess,
  loadPersonalAccessTokens,
  loadPersonalAccessTokensFailure,
  loadPersonalAccessTokensSuccess,
  revokePersonalAccessToken,
  revokePersonalAccessTokenFailure,
  revokePersonalAccessTokenSuccess,
  updatePersonalAccessToken,
  updatePersonalAccessTokenFailure,
  updatePersonalAccessTokenSuccess,
} from './personal-access-tokens.actions';

function sortTokens(tokens: PersonalAccessTokenResponseDto[]): PersonalAccessTokenResponseDto[] {
  return [...tokens].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name));
}

export interface PersonalAccessTokensState {
  tokens: PersonalAccessTokenResponseDto[];
  loading: boolean;
  saving: boolean;
  revoking: boolean;
  /** Load failure of the token list (inline page state). */
  error: string | null;
  /** Failure of the last create / update / revoke (inline in the open form, otherwise a toast). */
  mutationError: string | null;
  scopes: PersonalAccessTokenScopeDto[];
  scopesLoading: boolean;
  scopesError: string | null;
  lastCreatedPlaintext: string | null;
  /** The last create failed with `STEP_UP_REQUIRED` (sign in again before creating tokens). */
  stepUpRequired: boolean;
  /** Second factor the last create / scope widening asked for (`STEP_UP_2FA_*`), with WebAuthn request options. */
  secondFactorChallenge: SecondFactorChallenge | null;
}

/** A `…_REQUIRED` challenge asks for the second factor (the form shows it); `…_INVALID` is an error. */
function isSecondFactorRequest(challenge: SecondFactorChallenge | null | undefined): boolean {
  return !!challenge && challenge.code.endsWith('_REQUIRED');
}

export const initialPersonalAccessTokensState: PersonalAccessTokensState = {
  tokens: [],
  loading: false,
  saving: false,
  revoking: false,
  error: null,
  mutationError: null,
  scopes: [],
  scopesLoading: false,
  scopesError: null,
  lastCreatedPlaintext: null,
  stepUpRequired: false,
  secondFactorChallenge: null,
};

export const personalAccessTokensReducer = createReducer(
  initialPersonalAccessTokensState,
  on(loadPersonalAccessTokens, (state) => ({
    ...state,
    loading: true,
    error: null,
  })),
  on(loadPersonalAccessTokensSuccess, (state, { tokens }) => ({
    ...state,
    loading: false,
    tokens: sortTokens(tokens),
    error: null,
  })),
  on(loadPersonalAccessTokensFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(loadPersonalAccessTokenScopes, (state) => ({
    ...state,
    scopesLoading: true,
    scopesError: null,
  })),
  on(loadPersonalAccessTokenScopesSuccess, (state, { scopes }) => ({
    ...state,
    scopesLoading: false,
    scopes,
    scopesError: null,
  })),
  on(loadPersonalAccessTokenScopesFailure, (state, { error }) => ({
    ...state,
    scopesLoading: false,
    scopesError: error,
  })),
  on(createPersonalAccessToken, (state) => ({
    ...state,
    saving: true,
    mutationError: null,
    stepUpRequired: false,
  })),
  on(createPersonalAccessTokenSuccess, (state, { token }) => {
    const { token: plaintext, ...listItem } = token;

    return {
      ...state,
      saving: false,
      tokens: sortTokens([...state.tokens.filter((item) => item.id !== listItem.id), listItem]),
      lastCreatedPlaintext: plaintext ?? null,
      mutationError: null,
      secondFactorChallenge: null,
    };
  }),
  on(createPersonalAccessTokenFailure, (state, { error, stepUpRequired, secondFactorChallenge }) => ({
    ...state,
    saving: false,
    mutationError: isSecondFactorRequest(secondFactorChallenge) ? null : error,
    stepUpRequired: stepUpRequired === true,
    secondFactorChallenge: secondFactorChallenge ?? null,
  })),
  on(updatePersonalAccessToken, (state) => ({
    ...state,
    saving: true,
    mutationError: null,
  })),
  on(updatePersonalAccessTokenSuccess, (state, { token }) => ({
    ...state,
    saving: false,
    tokens: sortTokens([...state.tokens.filter((item) => item.id !== token.id), token]),
    mutationError: null,
    secondFactorChallenge: null,
  })),
  on(updatePersonalAccessTokenFailure, (state, { error, secondFactorChallenge }) => ({
    ...state,
    saving: false,
    mutationError: isSecondFactorRequest(secondFactorChallenge) ? null : error,
    secondFactorChallenge: secondFactorChallenge ?? null,
  })),
  on(clearPersonalAccessTokenSecondFactor, (state) => ({ ...state, secondFactorChallenge: null })),
  on(revokePersonalAccessToken, (state) => ({
    ...state,
    revoking: true,
    mutationError: null,
  })),
  on(revokePersonalAccessTokenSuccess, (state, { id }) => ({
    ...state,
    revoking: false,
    tokens: state.tokens.filter((item) => item.id !== id),
    mutationError: null,
  })),
  on(revokePersonalAccessTokenFailure, (state, { error }) => ({
    ...state,
    revoking: false,
    mutationError: error,
  })),
  on(clearCreatedPersonalAccessTokenPlaintext, (state) => ({
    ...state,
    lastCreatedPlaintext: null,
    stepUpRequired: false,
  })),
  on(clearPersonalAccessTokensError, (state) => ({
    ...state,
    error: null,
    mutationError: null,
  })),
);
