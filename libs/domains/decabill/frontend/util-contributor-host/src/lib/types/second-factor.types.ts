import type { Type } from '@angular/core';

export type SecondFactorMethod = 'email' | 'totp' | 'webauthn' | 'backup_code';

/** Second factor that the server asks for before it does something sensitive. */
export interface SecondFactorChallenge {
  /** The server has not got a second factor yet, or the one it got is wrong. */
  code: string;
  method: SecondFactorMethod;
  methods: SecondFactorMethod[];
  /** Options of the prompt for a security key, only passed on. */
  webauthn: object | null;
}

/** How the console asks for the second factor of the signed-in person. */
export interface SecondFactorApi {
  /** Shown by `SecondFactorPromptDirective`. */
  readonly component: Type<unknown>;
  /** What the server asks for, or `null` if the request failed for another reason. */
  readChallenge(error: unknown): SecondFactorChallenge | null;
  isCodeComplete(method: SecondFactorMethod, code: string): boolean;
  /** The code as the server expects it. */
  normalizeCode(method: SecondFactorMethod, code: string): string;
}
