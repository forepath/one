import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';

import type { SecondFactorChallenge } from '../../services/second-factor';
import type {
  CreatePersonalAccessTokenDto,
  PersonalAccessTokenResponseDto,
  PersonalAccessTokenScopeDto,
  UpdatePersonalAccessTokenDto,
} from '../../types/personal-access-token.types';

import {
  clearPersonalAccessTokenSecondFactor,
  clearCreatedPersonalAccessTokenPlaintext,
  clearPersonalAccessTokensError,
  createPersonalAccessToken,
  loadPersonalAccessTokenScopes,
  loadPersonalAccessTokens,
  revokePersonalAccessToken,
  updatePersonalAccessToken,
} from './personal-access-tokens.actions';
import {
  selectLastCreatedPersonalAccessTokenPlaintext,
  selectPersonalAccessTokenScopes,
  selectPersonalAccessTokenScopesError,
  selectPersonalAccessTokenScopesLoading,
  selectPersonalAccessTokens,
  selectPersonalAccessTokensError,
  selectPersonalAccessTokensMutationError,
  selectPersonalAccessTokensLoading,
  selectPersonalAccessTokensRevoking,
  selectPersonalAccessTokensSaving,
  selectPersonalAccessTokenSecondFactorChallenge,
  selectPersonalAccessTokenStepUpRequired,
} from './personal-access-tokens.selectors';

@Injectable({
  providedIn: 'root',
})
export class PersonalAccessTokensFacade {
  private readonly store = inject(Store);

  readonly tokens$: Observable<PersonalAccessTokenResponseDto[]> = this.store.select(selectPersonalAccessTokens);
  readonly loading$: Observable<boolean> = this.store.select(selectPersonalAccessTokensLoading);
  /** Load failure of the token list. */
  readonly error$: Observable<string | null> = this.store.select(selectPersonalAccessTokensError);
  /** Failure of the last create / update / revoke. */
  readonly mutationError$: Observable<string | null> = this.store.select(selectPersonalAccessTokensMutationError);
  readonly saving$: Observable<boolean> = this.store.select(selectPersonalAccessTokensSaving);
  readonly revoking$: Observable<boolean> = this.store.select(selectPersonalAccessTokensRevoking);
  readonly scopes$: Observable<PersonalAccessTokenScopeDto[]> = this.store.select(selectPersonalAccessTokenScopes);
  readonly scopesLoading$: Observable<boolean> = this.store.select(selectPersonalAccessTokenScopesLoading);
  readonly scopesError$: Observable<string | null> = this.store.select(selectPersonalAccessTokenScopesError);
  readonly lastCreatedPlaintext$: Observable<string | null> = this.store.select(
    selectLastCreatedPersonalAccessTokenPlaintext,
  );
  /** The last create needs a recent sign-in first (`STEP_UP_REQUIRED`). */
  readonly stepUpRequired$: Observable<boolean> = this.store.select(selectPersonalAccessTokenStepUpRequired);
  /** Second factor the last create / scope widening asked for (offered methods, WebAuthn request options). */
  readonly secondFactorChallenge$: Observable<SecondFactorChallenge | null> = this.store.select(
    selectPersonalAccessTokenSecondFactorChallenge,
  );

  clearSecondFactor(): void {
    this.store.dispatch(clearPersonalAccessTokenSecondFactor());
  }

  load(): void {
    this.store.dispatch(loadPersonalAccessTokens());
  }

  loadScopes(): void {
    this.store.dispatch(loadPersonalAccessTokenScopes());
  }

  create(dto: CreatePersonalAccessTokenDto): void {
    this.store.dispatch(createPersonalAccessToken({ dto }));
  }

  update(id: string, dto: UpdatePersonalAccessTokenDto): void {
    this.store.dispatch(updatePersonalAccessToken({ id, dto }));
  }

  revoke(id: string): void {
    this.store.dispatch(revokePersonalAccessToken({ id }));
  }

  clearCreatedPlaintext(): void {
    this.store.dispatch(clearCreatedPersonalAccessTokenPlaintext());
  }

  clearError(): void {
    this.store.dispatch(clearPersonalAccessTokensError());
  }
}
