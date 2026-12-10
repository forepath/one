import { randomBytes } from 'node:crypto';

import {
  UserEntity,
  UserWebAuthnCredentialEntity,
  type WebAuthnDeviceType,
  type WebAuthnTransport,
} from '@forepath/identity/backend';
import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';

import { ExternalAuthStatesRepository } from '../repositories/external-auth-states.repository';
import { UserWebAuthnCredentialsRepository } from '../repositories/user-webauthn-credentials.repository';
import { UsersRepository } from '../repositories/users.repository';
import { resolveWebAuthnRelyingParty, type WebAuthnRelyingParty } from '../utils/webauthn-config.util';

/** What a WebAuthn challenge was issued for; a challenge only verifies for the same user and purpose. */
export type WebAuthnCeremonyPurpose = 'registration' | 'login' | 'step_up' | 'app_authorize';

/** Challenges (and the browser prompt) stay valid for 5 minutes. */
export const WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** Upper bound of credentials per account. */
export const WEBAUTHN_MAX_CREDENTIALS_PER_USER = 10;

const KNOWN_TRANSPORTS: ReadonlySet<string> = new Set([
  'ble',
  'cable',
  'hybrid',
  'internal',
  'nfc',
  'smart-card',
  'usb',
]);

export const WEBAUTHN_UNAVAILABLE_MESSAGE =
  'Security keys and passkeys are temporarily unavailable. Please try again later or contact an administrator.';

/** Challenge of a WebAuthn response (`clientDataJSON.challenge`), or null when the response is malformed. */
export function readWebAuthnChallenge(clientDataJSON: unknown): string | null {
  if (typeof clientDataJSON !== 'string' || clientDataJSON.length === 0) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8'));
    const challenge = (parsed as { challenge?: unknown } | null)?.challenge;

    return typeof challenge === 'string' && challenge.length > 0 ? challenge : null;
  } catch {
    return null;
  }
}

/**
 * WebAuthn ceremonies (registration and assertion) for the login second factor. Challenges are random, single use,
 * bound to the user and the purpose, and expire after {@link WEBAUTHN_CHALLENGE_TTL_MS}. Assertions are checked
 * against the configured origins and RP ID, the credential must belong to the user, and the signature counter
 * advances with a compare-and-set (a counter that goes back marks a cloned authenticator and is rejected).
 */
@Injectable()
export class WebAuthnService {
  private readonly logger = new Logger(WebAuthnService.name);

  constructor(
    private readonly credentials: UserWebAuthnCredentialsRepository,
    private readonly states: ExternalAuthStatesRepository,
    private readonly usersRepository: UsersRepository,
  ) {}

  /** Relying party from the environment (null: WebAuthn is not configured for this deployment). */
  getRelyingParty(): WebAuthnRelyingParty | null {
    return resolveWebAuthnRelyingParty();
  }

  isAvailable(): boolean {
    return this.getRelyingParty() !== null;
  }

  async countCredentials(userId: string): Promise<number> {
    return this.credentials.countForUser(userId);
  }

  async countCredentialsByUserIds(userIds: string[]): Promise<Map<string, number>> {
    return this.credentials.countByUserIds(userIds);
  }

  async listCredentials(userId: string): Promise<UserWebAuthnCredentialEntity[]> {
    return this.credentials.listForUser(userId);
  }

  async renameCredential(userId: string, id: string, name: string): Promise<UserWebAuthnCredentialEntity | null> {
    if (!(await this.credentials.rename(userId, id, name))) {
      return null;
    }

    return this.credentials.findForUser(userId, id);
  }

  async findCredential(userId: string, id: string): Promise<UserWebAuthnCredentialEntity | null> {
    return this.credentials.findForUser(userId, id);
  }

  async removeCredential(userId: string, id: string): Promise<boolean> {
    return this.credentials.removeForUser(userId, id);
  }

  async removeAllCredentials(userId: string): Promise<number> {
    return this.credentials.removeAllForUser(userId);
  }

  /** Options for `navigator.credentials.create()`; already registered credentials are excluded. */
  async createRegistrationOptions(user: UserEntity): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const rp = this.requireRelyingParty();
    const existing = await this.credentials.listForUser(user.id);

    if (existing.length >= WEBAUTHN_MAX_CREDENTIALS_PER_USER) {
      throw new BadRequestException(
        `You can register at most ${WEBAUTHN_MAX_CREDENTIALS_PER_USER} security keys or passkeys. Remove one first.`,
      );
    }

    const userHandle = await this.ensureUserHandle(user);
    const options = await generateRegistrationOptions({
      rpName: rp.rpName,
      rpID: rp.rpId,
      userName: user.email,
      userDisplayName: user.email,
      userID: new Uint8Array(Buffer.from(userHandle, 'base64url')),
      timeout: WEBAUTHN_CHALLENGE_TTL_MS,
      attestationType: 'none',
      excludeCredentials: existing.map((credential) => ({
        id: credential.credentialId,
        transports: credential.transports ?? undefined,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    await this.saveChallenge(options.challenge, user.id, 'registration');

    return options;
  }

  /** Verifies a registration response against its (consumed) challenge and stores the credential. */
  async registerCredential(
    user: UserEntity,
    name: string,
    response: RegistrationResponseJSON,
  ): Promise<UserWebAuthnCredentialEntity> {
    const rp = this.requireRelyingParty();
    const challenge = await this.consumeChallenge(response?.response?.clientDataJSON, user.id, 'registration');

    if (!challenge) {
      throw new BadRequestException('The security key registration expired or is invalid. Please start again.');
    }

    let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;

    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: rp.origins,
        expectedRPID: rp.rpId,
        requireUserVerification: false,
      });
    } catch (error) {
      this.logger.warn(`WebAuthn registration rejected: ${error instanceof Error ? error.message : String(error)}`);
      throw new BadRequestException('The security key registration could not be verified.');
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new BadRequestException('The security key registration could not be verified.');
    }

    const info = verification.registrationInfo;

    if (await this.credentials.existsByCredentialId(info.credential.id)) {
      throw new BadRequestException('This security key or passkey is already registered.');
    }

    if ((await this.credentials.countForUser(user.id)) >= WEBAUTHN_MAX_CREDENTIALS_PER_USER) {
      throw new BadRequestException(
        `You can register at most ${WEBAUTHN_MAX_CREDENTIALS_PER_USER} security keys or passkeys. Remove one first.`,
      );
    }

    return this.credentials.create({
      userId: user.id,
      credentialId: info.credential.id,
      publicKey: Buffer.from(info.credential.publicKey),
      signCount: String(info.credential.counter ?? 0),
      transports: this.sanitizeTransports(info.credential.transports),
      aaguid: info.aaguid ?? null,
      deviceType: info.credentialDeviceType as WebAuthnDeviceType,
      backedUp: info.credentialBackedUp,
      name,
    });
  }

  /**
   * Options for `navigator.credentials.get()` limited to the user's credentials, or null when the user has none or
   * WebAuthn is not configured.
   */
  async createAuthenticationOptions(
    user: UserEntity,
    purpose: Exclude<WebAuthnCeremonyPurpose, 'registration'>,
  ): Promise<PublicKeyCredentialRequestOptionsJSON | null> {
    const rp = this.getRelyingParty();

    if (!rp) {
      return null;
    }

    const existing = await this.credentials.listForUser(user.id);

    if (existing.length === 0) {
      return null;
    }

    const options = await generateAuthenticationOptions({
      rpID: rp.rpId,
      timeout: WEBAUTHN_CHALLENGE_TTL_MS,
      userVerification: 'preferred',
      allowCredentials: existing.map((credential) => ({
        id: credential.credentialId,
        transports: credential.transports ?? undefined,
      })),
    });

    await this.saveChallenge(options.challenge, user.id, purpose);

    return options;
  }

  /**
   * `true` when `response` is a valid assertion of one of the user's credentials for a challenge issued to this user
   * for `purpose`. The challenge is consumed either way; malformed input answers `false`, never throws.
   */
  async verifyAuthentication(
    user: UserEntity,
    /** The client's assertion; missing or malformed ones are rejected (`false`). */
    response: AuthenticationResponseJSON | null | undefined,
    purpose: Exclude<WebAuthnCeremonyPurpose, 'registration'>,
  ): Promise<boolean> {
    const rp = this.getRelyingParty();

    if (!rp || typeof response?.id !== 'string' || response.id.length === 0) {
      return false;
    }

    const challenge = await this.consumeChallenge(response.response?.clientDataJSON, user.id, purpose);

    if (!challenge) {
      return false;
    }

    const credential = await this.credentials.findByCredentialIdForUser(user.id, response.id);

    if (!credential) {
      return false;
    }

    try {
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: rp.origins,
        expectedRPID: rp.rpId,
        credential: {
          id: credential.credentialId,
          publicKey: new Uint8Array(credential.publicKey),
          counter: Number(credential.signCount),
          transports: credential.transports ?? undefined,
        },
        requireUserVerification: false,
      });

      if (!verification.verified) {
        return false;
      }

      return this.credentials.recordUse(
        credential.id,
        credential.signCount,
        verification.authenticationInfo.newCounter,
      );
    } catch (error) {
      this.logger.warn(`WebAuthn assertion rejected: ${error instanceof Error ? error.message : String(error)}`);

      return false;
    }
  }

  private requireRelyingParty(): WebAuthnRelyingParty {
    const rp = this.getRelyingParty();

    if (!rp) {
      throw new ServiceUnavailableException(WEBAUTHN_UNAVAILABLE_MESSAGE);
    }

    return rp;
  }

  private async saveChallenge(challenge: string, userId: string, purpose: WebAuthnCeremonyPurpose): Promise<void> {
    await this.states.save('webauthn_challenge', challenge, new Date(Date.now() + WEBAUTHN_CHALLENGE_TTL_MS), {
      userId,
      value: purpose,
    });
  }

  /** Consumes the challenge named by `clientDataJSON`; returns it only when it was issued to `userId` for `purpose`. */
  private async consumeChallenge(
    clientDataJSON: unknown,
    userId: string,
    purpose: WebAuthnCeremonyPurpose,
  ): Promise<string | null> {
    const challenge = readWebAuthnChallenge(clientDataJSON);

    if (!challenge) {
      return null;
    }

    const state = await this.states.consume('webauthn_challenge', challenge);

    if (!state || state.userId !== userId || state.value !== purpose) {
      return null;
    }

    return challenge;
  }

  private async ensureUserHandle(user: UserEntity): Promise<string> {
    if (user.webauthnUserHandle) {
      return user.webauthnUserHandle;
    }

    const handle = randomBytes(32).toString('base64url');

    await this.usersRepository.update(user.id, { webauthnUserHandle: handle });
    user.webauthnUserHandle = handle;

    return handle;
  }

  private sanitizeTransports(transports: string[] | undefined): WebAuthnTransport[] | null {
    const known = (transports ?? []).filter((transport) => KNOWN_TRANSPORTS.has(transport)) as WebAuthnTransport[];

    return known.length > 0 ? [...new Set(known)] : null;
  }
}
