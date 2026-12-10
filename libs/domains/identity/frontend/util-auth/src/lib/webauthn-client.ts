import { InjectionToken } from '@angular/core';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/browser';

import { getDesktopSessionBridge } from './app-session';

export type {
  AuthenticationResponseJSON as WebAuthnAssertion,
  PublicKeyCredentialCreationOptionsJSON as WebAuthnCreationOptions,
  PublicKeyCredentialRequestOptionsJSON as WebAuthnRequestOptions,
  RegistrationResponseJSON as WebAuthnRegistration,
};

/** Why a WebAuthn prompt did not produce a credential (shown as a translated message by the caller). */
export type WebAuthnClientFailure = 'cancelled' | 'unsupported' | 'already-registered' | 'failed';

export class WebAuthnClientError extends Error {
  constructor(
    readonly reason: WebAuthnClientFailure,
    message: string,
  ) {
    super(message);
    this.name = 'WebAuthnClientError';
  }
}

function isIpAddressHost(hostname: string): boolean {
  return /^[0-9.]+$/.test(hostname) || hostname.includes(':') || hostname.startsWith('[');
}

/**
 * `true` when this console can use security keys / passkeys: a browser with WebAuthn on an origin that can be a
 * WebAuthn relying party. The desktop consoles serve the UI from `http://127.0.0.1:<port>` (an IP address cannot be an
 * RP ID), so WebAuthn is web-only there and the user signs in with another second factor.
 */
export function isWebAuthnUsable(hostname: string | undefined = globalThis.location?.hostname): boolean {
  if (typeof window === 'undefined' || hostname === undefined) {
    return false;
  }

  if (getDesktopSessionBridge() !== null || isIpAddressHost(hostname)) {
    return false;
  }

  try {
    return browserSupportsWebAuthn() && window.isSecureContext !== false;
  } catch {
    return false;
  }
}

function toClientError(error: unknown): WebAuthnClientError {
  const name = (error as { name?: unknown } | null)?.name;
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : String(error);

  if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || name === 'InvalidStateError') {
    return new WebAuthnClientError('already-registered', message);
  }

  if (name === 'NotAllowedError' || name === 'AbortError' || code === 'ERROR_CEREMONY_ABORTED') {
    return new WebAuthnClientError('cancelled', message);
  }

  if (name === 'NotSupportedError' || name === 'SecurityError') {
    return new WebAuthnClientError('unsupported', message);
  }

  return new WebAuthnClientError('failed', message);
}

/** Asks the browser for an assertion (security key, Windows Hello, Touch ID, passkey). */
export async function requestWebAuthnAssertion(
  options: PublicKeyCredentialRequestOptionsJSON,
): Promise<AuthenticationResponseJSON> {
  if (!isWebAuthnUsable()) {
    throw new WebAuthnClientError('unsupported', 'WebAuthn is not available in this browser or app.');
  }

  try {
    return await startAuthentication({ optionsJSON: options });
  } catch (error) {
    throw toClientError(error);
  }
}

/** Asks the browser to create a new credential for the given creation options. */
export async function createWebAuthnCredential(
  options: PublicKeyCredentialCreationOptionsJSON,
): Promise<RegistrationResponseJSON> {
  if (!isWebAuthnUsable()) {
    throw new WebAuthnClientError('unsupported', 'WebAuthn is not available in this browser or app.');
  }

  try {
    return await startRegistration({ optionsJSON: options });
  } catch (error) {
    throw toClientError(error);
  }
}

/** Browser WebAuthn access as an injectable (components use it so tests can replace the browser prompt). */
export interface WebAuthnClient {
  isUsable(): boolean;
  requestAssertion(options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON>;
  createCredential(options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON>;
}

export const WEBAUTHN_CLIENT = new InjectionToken<WebAuthnClient>('WEBAUTHN_CLIENT', {
  providedIn: 'root',
  factory: () => ({
    isUsable: () => isWebAuthnUsable(),
    requestAssertion: requestWebAuthnAssertion,
    createCredential: createWebAuthnCredential,
  }),
});
