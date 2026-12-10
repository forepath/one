import { HttpErrorResponse } from '@angular/common/http';
import type { WebAuthnAssertion, WebAuthnRequestOptions } from '@forepath/identity/frontend';

import type { Login2faMethod } from '../state/authentication/authentication.types';

const METHODS: readonly Login2faMethod[] = ['email', 'totp', 'webauthn', 'backup_code'];

function isMethod(value: unknown): value is Login2faMethod {
  return typeof value === 'string' && (METHODS as readonly string[]).includes(value);
}

/**
 * Second factor the API asks for (`…_2FA_REQUIRED`) or rejected (`…_2FA_INVALID`): the preferred `method`, every
 * offered method and, when WebAuthn is offered, fresh request options for `navigator.credentials.get()`.
 */
export interface SecondFactorChallenge {
  /** Error code of the answer (e.g. `LOGIN_2FA_REQUIRED`, `STEP_UP_2FA_INVALID`). */
  code: string;
  method: Login2faMethod;
  methods: Login2faMethod[];
  webauthn: WebAuthnRequestOptions | null;
}

/** Proof answering a {@link SecondFactorChallenge}: a code, or a WebAuthn assertion. */
export interface SecondFactorProof {
  code?: string;
  method?: Login2faMethod;
  webauthn?: WebAuthnAssertion;
}

/**
 * The second-factor challenge of an error answer whose `code` is one of `codes`, or null. Older APIs answer without
 * `methods`: the single `method` is used then.
 */
export function readSecondFactorChallenge(error: unknown, codes: readonly string[]): SecondFactorChallenge | null {
  if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') {
    return null;
  }

  const body = error.error as { code?: unknown; method?: unknown; methods?: unknown; webauthn?: unknown };

  if (typeof body.code !== 'string' || !codes.includes(body.code) || !isMethod(body.method)) {
    return null;
  }

  const methods = Array.isArray(body.methods) ? body.methods.filter(isMethod) : [];
  const webauthn =
    body.webauthn &&
    typeof body.webauthn === 'object' &&
    typeof (body.webauthn as { challenge?: unknown }).challenge === 'string'
      ? (body.webauthn as WebAuthnRequestOptions)
      : null;

  return {
    code: body.code,
    method: body.method,
    methods: methods.length > 0 ? methods : [body.method],
    webauthn,
  };
}

/** Characters of a complete code per method (backup codes: 10, without the separator). */
export function secondFactorCodeLength(method: Login2faMethod | null | undefined): number {
  return method === 'backup_code' ? 10 : 6;
}

/** The code as the API expects it: uppercase for email and backup codes, `XXXXX-XXXXX` for backup codes. */
export function normalizeSecondFactorCode(method: Login2faMethod | null | undefined, code: string): string {
  const compact = code.replace(/[^A-Za-z0-9]/g, '');

  if (method === 'backup_code') {
    const upper = compact.toUpperCase();

    return upper.length === 10 ? `${upper.slice(0, 5)}-${upper.slice(5)}` : upper;
  }

  return method === 'email' ? compact.toUpperCase() : compact;
}

/** `true` when `code` is complete for the method (authenticator codes: digits only). */
export function isSecondFactorCodeComplete(method: Login2faMethod | null | undefined, code: string): boolean {
  const compact = code.replace(/[^A-Za-z0-9]/g, '');

  if (method === 'totp') {
    return /^\d{6}$/.test(compact);
  }

  return compact.length === secondFactorCodeLength(method);
}

/** Request body fields of a proof (only what is set). */
export function secondFactorProofBody(proof: SecondFactorProof | undefined): SecondFactorProof {
  if (!proof) {
    return {};
  }

  return {
    ...(proof.method ? { method: proof.method } : {}),
    ...(proof.code ? { code: proof.code } : {}),
    ...(proof.webauthn ? { webauthn: proof.webauthn } : {}),
  };
}
