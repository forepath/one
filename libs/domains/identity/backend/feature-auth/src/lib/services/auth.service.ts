import { randomUUID } from 'node:crypto';

import {
  UserEntity,
  UserRole,
  createConfirmationCode,
  getAuthenticationMethod,
  validateConfirmationCode,
  IDENTITY_EMAIL_DISPATCHER,
  type IdentityRefreshSessionRevokedReason,
  type IIdentityEmailDispatcher,
} from '@forepath/identity/backend';
import { STEP_UP_REQUIRED_CODE } from '@forepath/shared/shared/util-security';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import * as bcrypt from 'bcrypt';

import { APP_ACCESS_TOKEN_TTL_SECONDS, APP_JWT_AMR } from '../constants/app.constants';
import {
  AUTH_THROTTLED_CODE,
  EMAIL_NOT_CONFIRMED_CODE,
  EMAIL_NOT_CONFIRMED_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  LOGIN_2FA_INVALID_CODE,
  LOGIN_2FA_INVALID_MESSAGE,
  LOGIN_2FA_REQUIRED_CODE,
  LOGIN_2FA_REQUIRED_MESSAGE,
  STEP_UP_2FA_INVALID_CODE,
  STEP_UP_2FA_REQUIRED_CODE,
  STEP_UP_REQUIRED_MESSAGE,
  STEP_UP_SAML_REQUIRED_MESSAGE,
  isForceLogin2faEnabled,
  type Login2faMethod,
} from '../constants/auth-error.constants';
import { DUMMY_PAT_BCRYPT_HASH, PAT_TOKEN_PREFIX } from '../constants/pat.constants';
import { TwoFactorStatusDto } from '../dto/auth/two-factor-status.dto';
import type { WebAuthnCredentialResponseDto } from '../dto/auth/webauthn.dto';
import { RevokedUserTokensRepository } from '../repositories/revoked-user-tokens.repository';
import { UsersRepository } from '../repositories/users.repository';
import { SAML_STEP_UP_MAX_SESSION_AGE_MS } from '../utils/session-config.util';
import type { IssuedSessionTokens } from '../utils/session-transport.util';
import { buildTotpOtpauthUrl, createTotpSecret, matchTotpCodeStep } from '../utils/totp.utils';

import { BackupCodesService, normalizeBackupCode } from './backup-codes.service';
import { PersonalAccessTokenService } from './personal-access-token.service';
import { UserAuthThrottleService } from './user-auth-throttle.service';
import { type UserSessionInvalidationScope, UserSessionService } from './user-session.service';
import { UsersService } from './users.service';
import { WEBAUTHN_UNAVAILABLE_MESSAGE, WebAuthnService, type WebAuthnCeremonyPurpose } from './webauthn.service';

export interface LogoutOptions {
  /** Refresh session (`sid`) of the access token used for the logout. */
  sessionId?: string;
  jti?: string;
  tokenExpiresAt?: Date;
  /** Logout everywhere: every session, app session and personal access token of the user. */
  invalidateAllSessions?: boolean;
}

/** Lifetime of PAT-exchanged JWTs (live-checked against the PAT on every request). */
const PAT_JWT_EXPIRES_IN = '7d';
const PASSWORD_RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour
const LOGIN_2FA_EMAIL_TOKEN_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
/** Matches the per-account limit of one second-factor email per minute (UserAuthThrottleService). */
const SECOND_FACTOR_EMAIL_RETRY_AFTER_SECONDS = 60;

/** Response of the PAT exchange (`POST /auth/token`). */
export interface LoginResponse {
  access_token: string;
  user: { id: string; email: string; role: UserRole };
  scopes?: string[];
}

export interface SessionUserSummary {
  id: string;
  email: string;
  role: UserRole;
}

/**
 * A started (or re-issued) interactive session: the controller turns `session` into `access_token`, `expires_in`,
 * `csrf_token` and the refresh token transport (cookie or body), the remaining fields are the response body.
 */
export interface SessionLoginResult {
  user: SessionUserSummary;
  session: IssuedSessionTokens;
}

export interface SessionMessageResult {
  message: string;
  session: IssuedSessionTokens;
}

/**
 * Second-factor proof: a code (email OTP / TOTP) or a WebAuthn assertion. `method` names which offered method it
 * answers; without it a code counts as TOTP when enrolled (email otherwise) and an assertion as WebAuthn.
 */
export interface SecondFactorProof {
  code?: string;
  method?: Login2faMethod;
  webauthn?: AuthenticationResponseJSON;
}

/** Second-factor proof from a request DTO (the DTOs validate the WebAuthn JSON shape). */
export function toSecondFactorProof(input: {
  code?: string;
  method?: Login2faMethod;
  webauthn?: unknown;
}): SecondFactorProof {
  return {
    code: input.code,
    method: input.method,
    webauthn: input.webauthn as AuthenticationResponseJSON | undefined,
  };
}

/** Step-up input for sensitive actions of interactive sessions (PAT create / scope widening). */
export interface StepUpInput extends SecondFactorProof {
  currentPassword?: string;
}

/** Purposes of a second-factor check (WebAuthn challenges are bound to one). */
export type SecondFactorPurpose = Exclude<WebAuthnCeremonyPurpose, 'registration'>;

/** Second factors of an account (see {@link AuthService.getSecondFactorMethods}). */
interface ResolvedSecondFactors {
  methods: Login2faMethod[];
  /** WebAuthn is the account's only strong factor but not configured: fail closed (503), never fall back. */
  webauthnBlocked: boolean;
  webauthnCredentialCount: number;
}

/** Freshly generated backup codes: shown once, never retrievable again. */
export interface BackupCodesResult {
  codes: string[];
  generatedAt: string;
  remaining: number;
}

/** Interactive principal generating backup codes (session start decides whether the first batch needs a step-up). */
export interface BackupCodesPrincipal {
  id: string;
  sid?: string;
}

export interface WebAuthnRegistrationResult extends SessionMessageResult {
  credential: WebAuthnCredentialResponseDto;
}

/** Interactive principal performing a step-up (from the access JWT). */
export interface StepUpPrincipal {
  id: string;
  /** Refresh session id (`sid`) of the access token. */
  sid?: string;
}

export interface GenerateTokenOptions {
  /** `pwd` password console session, `saml` SAML console session, `pat` personal access token. */
  amr: 'pwd' | 'saml' | 'pat';
  scopes?: string[];
  patId?: string;
}

export interface AppAccessTokenOptions {
  scopes: string[];
  appId: string;
  appSessionId: string;
}

/** Error codes thrown by {@link AuthService.verifySecondFactor} (login vs. app grant page). */
export interface SecondFactorErrorCodes {
  required: string;
  invalid: string;
}

const LOGIN_SECOND_FACTOR_CODES: SecondFactorErrorCodes = {
  required: LOGIN_2FA_REQUIRED_CODE,
  invalid: LOGIN_2FA_INVALID_CODE,
};
const STEP_UP_SECOND_FACTOR_CODES: SecondFactorErrorCodes = {
  required: STEP_UP_2FA_REQUIRED_CODE,
  invalid: STEP_UP_2FA_INVALID_CODE,
};
const PASSWORD_RESET_REQUESTED_MESSAGE =
  'If an account exists with this email, you will receive a password reset code.';

export type ChangePasswordResponse = SessionMessageResult;

export interface RegisterResponse {
  user: { id: string; email: string; role: UserRole };
  message: string;
  /** True when the account is already confirmed (e.g. first user bootstrap). */
  emailConfirmed: boolean;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly revokedUserTokensRepository: RevokedUserTokensRepository,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly personalAccessTokenService: PersonalAccessTokenService,
    private readonly userSessionService: UserSessionService,
    private readonly throttle: UserAuthThrottleService,
    @Optional()
    @Inject(IDENTITY_EMAIL_DISPATCHER)
    private readonly emailDispatcher: IIdentityEmailDispatcher | null,
    /** Absent in minimal setups: accounts then have no WebAuthn factor. */
    @Optional() private readonly webAuthnService?: WebAuthnService | null,
    /** Absent in minimal setups: accounts then have no backup codes. */
    @Optional() private readonly backupCodesService?: BackupCodesService | null,
  ) {}

  /**
   * Password sign-in. Unknown, external (OIDC / SAML) and wrong-password attempts all answer with the same generic
   * error after the same bcrypt work; account state (locked, unconfirmed) is only revealed after a correct password.
   * Repeated failures lock password sign-in of the account with exponential backoff (429 `AUTH_THROTTLED`).
   */
  async login(email: string, password: string, proof: SecondFactorProof = {}): Promise<SessionLoginResult> {
    // PATs must use POST /auth/token — never accept them on interactive login.
    if (password.startsWith(PAT_TOKEN_PREFIX)) {
      await this.usersService.validatePassword(password, DUMMY_PAT_BCRYPT_HASH);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const user = await this.usersRepository.findByEmail(email);

    if (!user?.passwordHash) {
      await this.usersService.validatePassword(password, DUMMY_PAT_BCRYPT_HASH);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    await this.throttle.assertNotLocked(user.id, 'password');

    const valid = await this.usersService.validatePassword(password, user.passwordHash);

    if (!valid) {
      await this.throttle.recordFailure(user.id, 'password');
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    await this.throttle.recordSuccess(user.id, 'password');

    if (user.lockedAt) {
      throw new UnauthorizedException('This account is locked. Please contact an administrator.');
    }

    if (!user.emailConfirmedAt) {
      throw new UnauthorizedException({
        message: EMAIL_NOT_CONFIRMED_MESSAGE,
        code: EMAIL_NOT_CONFIRMED_CODE,
      });
    }

    await this.enforceLogin2fa(user, proof, LOGIN_SECOND_FACTOR_CODES, 'login');

    return {
      user: { id: user.id, email: user.email, role: user.role },
      session: await this.userSessionService.startSession(user, 'pwd'),
    };
  }

  async getTwoFactorStatus(userId: string): Promise<TwoFactorStatusDto> {
    const user = await this.usersRepository.findByIdOrThrow(userId);
    const resolved = await this.resolveSecondFactors(user);
    const methods = this.offeredMethods(resolved);
    const backupCodes = this.backupCodesService
      ? await this.backupCodesService.getState(user.id)
      : { remaining: 0, generatedAt: null };

    return {
      forceEnabled: isForceLogin2faEnabled(),
      emailEnabled: Boolean(user.email2faEnabledAt),
      backupCodesRemaining: backupCodes.remaining,
      backupCodesGeneratedAt: backupCodes.generatedAt ? backupCodes.generatedAt.toISOString() : null,
      // Enforced 2FA: offer the codes once right after the first sign-in (see `generateBackupCodes`).
      backupCodesSetupRequired:
        !!this.backupCodesService && !!user.passwordHash && isForceLogin2faEnabled() && !backupCodes.generatedAt,
      totpEnabled: Boolean(user.totpEnabledAt && user.totpSecret),
      webauthnEnabled: resolved.webauthnCredentialCount > 0,
      webauthnAvailable: this.webAuthnService?.isAvailable() ?? false,
      webauthnCredentialCount: resolved.webauthnCredentialCount,
      methods,
      method: methods[0] ?? null,
    };
  }

  async beginOrConfirmEmail2fa(userId: string, code?: string): Promise<{ message: string; pending?: boolean }> {
    let user = await this.usersRepository.findByIdOrThrow(userId);

    if (user.email2faEnabledAt) {
      return { message: 'Email two-factor authentication is already enabled.' };
    }

    if (!code) {
      await this.issueLogin2faEmailCode(user);

      return {
        message: 'A verification code was sent to your email. Submit it to enable email two-factor authentication.',
        pending: true,
      };
    }

    user = await this.usersRepository.findByIdOrThrow(userId);
    await this.throttle.assertNotLocked(user.id, 'second_factor');

    if (!(await this.consumeLogin2faEmailCode(user, code, LOGIN_2FA_INVALID_CODE, { email2faEnabledAt: new Date() }))) {
      await this.throttle.recordFailure(user.id, 'second_factor');
      this.throwLogin2faInvalid('email');
    }

    await this.throttle.recordSuccess(user.id, 'second_factor');

    return { message: 'Email two-factor authentication enabled.' };
  }

  /** Requires the current password; ends every other session and re-issues the current one. */
  async disableEmail2fa(userId: string, currentPassword: string): Promise<SessionMessageResult> {
    const user = await this.usersRepository.findByIdOrThrow(userId);

    if (isForceLogin2faEnabled()) {
      throw new BadRequestException(
        'Email two-factor authentication is required by our organization and cannot be disabled.',
      );
    }

    await this.assertCurrentPassword(user, currentPassword);

    await this.usersRepository.update(user.id, {
      email2faEnabledAt: null,
      login2faEmailToken: null,
      login2faEmailTokenExpiresAt: null,
    });

    return {
      message: 'Email two-factor authentication disabled.',
      session: await this.reissuePasswordSession(user.id, 'interactive', 'second_factor_changed'),
    };
  }

  async setupTotp(userId: string, currentPassword: string): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.usersRepository.findByIdOrThrow(userId);

    await this.assertCurrentPassword(user, currentPassword);

    if (user.totpEnabledAt) {
      throw new BadRequestException(
        'Authenticator two-factor authentication is already enabled. Disable it before setting up a new authenticator.',
      );
    }

    const secret = createTotpSecret();
    const issuer = process.env.PRODUCT_NAME?.trim() || 'Forepath';

    await this.usersRepository.update(user.id, {
      totpSecret: secret,
      totpEnabledAt: null,
      totpLastUsedStep: null,
    });

    return {
      secret,
      otpauthUrl: buildTotpOtpauthUrl(secret, user.email, issuer),
    };
  }

  async confirmTotp(userId: string, code: string): Promise<SessionMessageResult> {
    const user = await this.usersRepository.findByIdOrThrow(userId);

    if (!user.totpSecret) {
      throw new BadRequestException('Authenticator setup has not been started.');
    }

    if (user.totpEnabledAt) {
      throw new BadRequestException('Authenticator two-factor authentication is already enabled.');
    }

    await this.verifyAuthenticatorCodeOrThrow(user, code);
    await this.usersRepository.update(user.id, { totpEnabledAt: new Date() });

    return {
      message: 'Authenticator two-factor authentication enabled.',
      session: await this.reissuePasswordSession(user.id, 'interactive', 'second_factor_changed'),
    };
  }

  /** Requires the current authenticator code and the current password. */
  async disableTotp(userId: string, code: string, currentPassword: string): Promise<SessionMessageResult> {
    const user = await this.usersRepository.findByIdOrThrow(userId);

    if (!user.totpEnabledAt || !user.totpSecret) {
      throw new BadRequestException('Authenticator two-factor authentication is not enabled.');
    }

    await this.assertCurrentPassword(user, currentPassword);
    await this.verifyAuthenticatorCodeOrThrow(user, code);
    await this.clearTotpFields(user.id);

    return {
      message: 'Authenticator two-factor authentication disabled.',
      session: await this.reissuePasswordSession(user.id, 'interactive', 'second_factor_changed'),
    };
  }

  async listWebAuthnCredentials(userId: string): Promise<WebAuthnCredentialResponseDto[]> {
    const credentials = await this.requireWebAuthnService().listCredentials(userId);

    return credentials.map((credential) => this.toWebAuthnCredentialResponse(credential));
  }

  /**
   * Starts registering a security key / passkey: current password, plus a current second factor when the account
   * already has a strong one (so a stolen session and password cannot add an attacker's key).
   */
  async beginWebAuthnRegistration(
    userId: string,
    currentPassword: string,
    proof: SecondFactorProof,
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const webAuthn = this.requireWebAuthnService();
    const user = await this.usersRepository.findByIdOrThrow(userId);

    await this.assertCurrentPassword(user, currentPassword);

    const methods = await this.getSecondFactorMethods(user);

    // Backup codes are a fallback, not a strong factor of their own.
    if (methods.some((method) => method === 'webauthn' || method === 'totp')) {
      await this.enforceLogin2fa(user, proof, STEP_UP_SECOND_FACTOR_CODES, 'step_up');
    }

    return webAuthn.createRegistrationOptions(user);
  }

  /** Verifies and stores the new credential; ends every other session and re-issues the current one. */
  async completeWebAuthnRegistration(
    userId: string,
    name: string,
    response: RegistrationResponseJSON,
  ): Promise<WebAuthnRegistrationResult> {
    const webAuthn = this.requireWebAuthnService();
    const user = await this.usersRepository.findByIdOrThrow(userId);
    const credential = await webAuthn.registerCredential(user, this.normalizeCredentialName(name), response);

    return {
      message: 'Security key added.',
      credential: this.toWebAuthnCredentialResponse(credential),
      session: await this.reissuePasswordSession(user.id, 'interactive', 'second_factor_changed'),
    };
  }

  async renameWebAuthnCredential(userId: string, id: string, name: string): Promise<WebAuthnCredentialResponseDto> {
    const credential = await this.requireWebAuthnService().renameCredential(
      userId,
      id,
      this.normalizeCredentialName(name),
    );

    if (!credential) {
      throw new NotFoundException('Security key not found');
    }

    return this.toWebAuthnCredentialResponse(credential);
  }

  /** Requires the current password and a current second factor; ends every other session and re-issues this one. */
  async removeWebAuthnCredential(
    userId: string,
    id: string,
    currentPassword: string,
    proof: SecondFactorProof,
  ): Promise<SessionMessageResult> {
    const webAuthn = this.requireWebAuthnService();
    const user = await this.usersRepository.findByIdOrThrow(userId);

    if (!(await webAuthn.findCredential(user.id, id))) {
      throw new NotFoundException('Security key not found');
    }

    await this.assertCurrentPassword(user, currentPassword);
    await this.enforceLogin2fa(user, proof, STEP_UP_SECOND_FACTOR_CODES, 'step_up');

    if (!(await webAuthn.removeCredential(user.id, id))) {
      throw new NotFoundException('Security key not found');
    }

    return {
      message: 'Security key removed.',
      session: await this.reissuePasswordSession(user.id, 'interactive', 'second_factor_changed'),
    };
  }

  /**
   * Creates backup codes (replacing earlier ones). The first batch of a session younger than 10 minutes needs no
   * further proof (the codes page right after sign-in); every other generation, and every rotation, needs the current
   * password and a current second factor. Rotations send a security email.
   */
  async generateBackupCodes(principal: BackupCodesPrincipal, input: StepUpInput): Promise<BackupCodesResult> {
    if (!this.backupCodesService) {
      throw new ServiceUnavailableException('Backup codes are not available on this server.');
    }

    const user = await this.usersRepository.findByIdOrThrow(principal.id);

    if (!user.passwordHash) {
      throw new BadRequestException('This account uses external authentication. Backup codes are unavailable.');
    }

    const state = await this.backupCodesService.getState(user.id);
    const startedAt = principal.sid
      ? await this.userSessionService.getSessionStartedAt(principal.sid, principal.id)
      : null;
    const freshSession = !!startedAt && Date.now() - startedAt.getTime() <= SAML_STEP_UP_MAX_SESSION_AGE_MS;

    if (state.generatedAt || !freshSession) {
      if (!input.currentPassword) {
        throw new UnauthorizedException({
          message: STEP_UP_REQUIRED_MESSAGE,
          code: STEP_UP_REQUIRED_CODE,
          method: 'password',
        });
      }

      await this.assertCurrentPassword(user, input.currentPassword);
      await this.enforceLogin2fa(user, input, STEP_UP_SECOND_FACTOR_CODES, 'step_up');
    }

    const codes = await this.backupCodesService.generate(user.id);

    if (state.generatedAt) {
      await this.sendSecurityEmail(user, 'user.backup_codes_rotated', 'backup-codes-rotated', {});
    }

    return { codes, generatedAt: new Date().toISOString(), remaining: codes.length };
  }

  async exchangePat(token: string): Promise<LoginResponse> {
    const verified = await this.personalAccessTokenService.verifyToken(token);
    const accessToken = this.generateToken(verified.user, {
      amr: 'pat',
      scopes: verified.scopes,
      patId: verified.patId,
    });

    return {
      access_token: accessToken,
      user: { id: verified.user.id, email: verified.user.email, role: verified.user.role },
      scopes: verified.scopes,
    };
  }

  /**
   * App access JWT (`amr: ['pat', 'app']`): scoped like a PAT JWT and live-checked against the app session.
   * Short-lived; the app renews it with its rotating refresh token.
   */
  issueAppAccessToken(user: UserEntity, options: AppAccessTokenOptions): { accessToken: string; expiresIn: number } {
    const accessToken = this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        roles: [user.role],
        amr: [...APP_JWT_AMR],
        scopes: options.scopes,
        appId: options.appId,
        appSessionId: options.appSessionId,
        tv: user.tokenVersion ?? 0,
      },
      { expiresIn: APP_ACCESS_TOKEN_TTL_SECONDS, jwtid: randomUUID() },
    );

    return { accessToken, expiresIn: APP_ACCESS_TOKEN_TTL_SECONDS };
  }

  /**
   * Second factor the user must present for sensitive interactive confirmations, using the same rules as login:
   * authenticator when enrolled, otherwise email when enabled or forced. External (OIDC / SAML) accounts have no local
   * second factor - their identity provider enforces MFA at sign-in.
   */
  async getSecondFactorMethod(user: UserEntity): Promise<Login2faMethod | null> {
    return (await this.getSecondFactorMethods(user))[0] ?? null;
  }

  /**
   * Every second factor the user may answer with, preferred first: the enrolled strong factors (WebAuthn, then TOTP);
   * without one, email when forced or enabled. Empty for accounts without a local second factor (incl. OIDC / SAML).
   */
  async getSecondFactorMethods(user: UserEntity): Promise<Login2faMethod[]> {
    return this.offeredMethods(await this.resolveSecondFactors(user));
  }

  /**
   * Verify (or, for email without a code, issue) the user's second factor. Throws 401 with `codes.required`
   * when a code is needed and `codes.invalid` when it is wrong or expired. No-op without a second factor.
   */
  async verifySecondFactor(
    user: UserEntity,
    proof: SecondFactorProof,
    codes: SecondFactorErrorCodes,
    purpose: SecondFactorPurpose = 'step_up',
  ): Promise<void> {
    await this.enforceLogin2fa(user, proof, codes, purpose);
  }

  /**
   * Step-up for sensitive actions of an interactive session (creating a PAT, widening its scopes):
   * - `users`: current password (401 `STEP_UP_REQUIRED` when missing) plus the second factor when the account has one
   *   (401 `STEP_UP_2FA_REQUIRED` / `STEP_UP_2FA_INVALID`, email codes are sent like on login)
   * - `saml`: the session must have started less than 10 minutes ago, otherwise 401 `STEP_UP_REQUIRED` (sign in again)
   * - `oidc`: no local step-up (the identity provider owns re-authentication)
   */
  async assertStepUp(principal: StepUpPrincipal, input: StepUpInput): Promise<void> {
    const method = getAuthenticationMethod();

    if (method === 'users') {
      const user = await this.usersRepository.findByIdOrThrow(principal.id);

      if (!user.passwordHash) {
        return;
      }

      if (!input.currentPassword) {
        throw new UnauthorizedException({
          message: STEP_UP_REQUIRED_MESSAGE,
          code: STEP_UP_REQUIRED_CODE,
          method: 'password',
        });
      }

      await this.assertCurrentPassword(user, input.currentPassword);
      await this.verifySecondFactor(user, input, STEP_UP_SECOND_FACTOR_CODES, 'step_up');

      return;
    }

    if (method === 'saml') {
      const startedAt = principal.sid
        ? await this.userSessionService.getSessionStartedAt(principal.sid, principal.id)
        : null;

      if (!startedAt || Date.now() - startedAt.getTime() > SAML_STEP_UP_MAX_SESSION_AGE_MS) {
        throw new UnauthorizedException({
          message: STEP_UP_SAML_REQUIRED_MESSAGE,
          code: STEP_UP_REQUIRED_CODE,
          method: 'reauthenticate',
        });
      }
    }
  }

  async register(email: string, password: string): Promise<RegisterResponse> {
    if (process.env.DISABLE_SIGNUP === 'true') {
      throw new ServiceUnavailableException('Signup is disabled');
    }

    // First user of the tenant → admin; decided atomically inside UsersService.create.
    const created = await this.usersService.create({ email, password });
    const emailConfirmed = Boolean(created.emailConfirmedAt);

    if (emailConfirmed) {
      return {
        user: { id: created.id, email: created.email, role: created.role },
        message: 'Account created successfully. You can log in immediately.',
        emailConfirmed: true,
      };
    }

    return {
      user: { id: created.id, email: created.email, role: created.role },
      message:
        'Account created. Please confirm your email before logging in. Check your inbox for the confirmation code.',
      emailConfirmed: false,
    };
  }

  async confirmEmail(email: string, code: string): Promise<{ message: string }> {
    const user = await this.usersRepository.findByEmail(email);

    if (!user?.emailConfirmationToken) {
      // Same bcrypt work as a real check (no account enumeration by timing).
      await validateConfirmationCode(code, DUMMY_PAT_BCRYPT_HASH);
      throw new BadRequestException('Invalid or expired confirmation code');
    }

    await this.throttle.assertNotLocked(user.id, 'email_confirmation');

    const expectedTokenHash = user.emailConfirmationToken;

    if (user.emailConfirmationTokenExpiresAt && user.emailConfirmationTokenExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException('Invalid or expired confirmation code');
    }

    const valid = await validateConfirmationCode(code, expectedTokenHash);

    if (!valid) {
      await this.throttle.recordFailure(user.id, 'email_confirmation');
      throw new BadRequestException('Invalid or expired confirmation code');
    }

    const consumed = await this.usersRepository.consumeEmailConfirmationToken(user.id, expectedTokenHash);

    if (!consumed) {
      throw new BadRequestException('Invalid or expired confirmation code');
    }

    await this.throttle.recordSuccess(user.id, 'email_confirmation');

    return { message: 'Email confirmed successfully. You can now log in.' };
  }

  /**
   * Always answers the same way. Unknown and external accounts cost the same hashing work; known accounts get at most
   * one code per minute and five per hour (a code already sent stays valid).
   */
  async requestPasswordReset(email: string): Promise<{ message: string }> {
    const user = await this.usersRepository.findByEmail(email);

    if (!user || !user.passwordHash) {
      await createConfirmationCode().hash;

      return { message: PASSWORD_RESET_REQUESTED_MESSAGE };
    }

    if (!(await this.throttle.tryReserveEmail(user.id, 'reset_email'))) {
      await createConfirmationCode().hash;

      return { message: PASSWORD_RESET_REQUESTED_MESSAGE };
    }

    const { code, hash } = createConfirmationCode();
    const codeHash = await hash;
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_EXPIRY_MS);

    await this.usersRepository.update(user.id, {
      passwordResetToken: codeHash,
      passwordResetTokenExpiresAt: expiresAt,
    });

    try {
      await this.emailDispatcher?.publishEmail({
        eventType: 'user.password_reset_requested',
        to: user.email,
        templateKey: 'password-reset',
        templateContext: { code },
        userId: user.id,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'email enqueue failed';

      this.logger.error(`Failed to enqueue password reset email: ${message}`);
      await this.throttle.releaseEmail(user.id, 'reset_email').catch(() => undefined);
    }

    return { message: PASSWORD_RESET_REQUESTED_MESSAGE };
  }

  /** Sets a new password with an emailed code and ends everything the account holds (sessions, apps, PATs). */
  async resetPassword(email: string, code: string, newPassword: string): Promise<{ message: string }> {
    const user = await this.usersRepository.findByEmail(email);

    if (!user?.passwordResetToken) {
      await validateConfirmationCode(code, DUMMY_PAT_BCRYPT_HASH);
      throw new BadRequestException('Invalid or expired reset code');
    }

    await this.throttle.assertNotLocked(user.id, 'password_reset');

    if (!user.passwordResetTokenExpiresAt || user.passwordResetTokenExpiresAt < new Date()) {
      throw new BadRequestException('Reset code has expired');
    }

    const expectedTokenHash = user.passwordResetToken;
    const valid = await validateConfirmationCode(code, expectedTokenHash);

    if (!valid) {
      await this.throttle.recordFailure(user.id, 'password_reset');
      throw new BadRequestException('Invalid or expired reset code');
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const consumed = await this.usersRepository.consumePasswordResetToken(user.id, expectedTokenHash, passwordHash);

    if (!consumed) {
      throw new BadRequestException('Invalid or expired reset code');
    }

    await this.throttle.recordSuccess(user.id, 'password_reset');
    // The mailbox owner proved control: password sign-in is no longer locked by earlier failures.
    await this.throttle.recordSuccess(user.id, 'password');
    await this.invalidateAllSessions(user.id, 'all', 'password_reset');

    return { message: 'Password reset successfully. You can now log in with your new password.' };
  }

  /**
   * Changes the password, ends every other session and every app session (personal access tokens stay valid) and
   * re-issues the current session.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    newPasswordConfirmation: string,
  ): Promise<ChangePasswordResponse> {
    if (newPassword !== newPasswordConfirmation) {
      throw new BadRequestException('New password and confirmation do not match');
    }

    if (newPassword === currentPassword) {
      throw new BadRequestException('New password must be different from the current password');
    }

    const user = await this.usersRepository.findByIdOrThrow(userId);

    await this.assertCurrentPassword(user, currentPassword);

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await this.usersRepository.update(userId, { passwordHash });

    return {
      message: 'Password changed successfully.',
      session: await this.reissuePasswordSession(userId, 'credentials', 'password_changed'),
    };
  }

  /**
   * Ends the current session (its refresh session and the access token's `jti`). With `invalidateAllSessions` every
   * session, app session and personal access token of the user ends.
   */
  async logout(userId: string, options: LogoutOptions = {}): Promise<void> {
    if (options.invalidateAllSessions) {
      await this.invalidateAllSessions(userId, 'all', 'logout_all');

      return;
    }

    if (options.sessionId) {
      await this.userSessionService.revokeSession(options.sessionId, 'logout');
    }

    if (options.jti && options.tokenExpiresAt) {
      await this.revokedUserTokensRepository.revoke(options.jti, userId, options.tokenExpiresAt);
    }
  }

  /**
   * Console session for a user authenticated by an external identity provider whose assertions cannot be forwarded
   * as bearer tokens (SAML). Same lifetime, rotation, revocation and token-version rules as password sessions.
   */
  async startExternalSession(user: UserEntity, amr: 'saml'): Promise<IssuedSessionTokens> {
    return this.userSessionService.startSession(user, amr);
  }

  /**
   * Bumps the token version and ends the user's sessions; `scope` decides whether app sessions (`credentials`) and
   * personal access tokens (`all`) end too. Returns the new token version.
   */
  async invalidateAllSessions(
    userId: string,
    scope: UserSessionInvalidationScope = 'all',
    reason: IdentityRefreshSessionRevokedReason = 'logout_all',
  ): Promise<number> {
    return this.userSessionService.invalidateUserSessions(userId, scope, reason);
  }

  /** Invalidates the user's sessions (see {@link invalidateAllSessions}) and starts a fresh password session. */
  private async reissuePasswordSession(
    userId: string,
    scope: UserSessionInvalidationScope,
    reason: IdentityRefreshSessionRevokedReason,
  ): Promise<IssuedSessionTokens> {
    await this.invalidateAllSessions(userId, scope, reason);

    const updatedUser = await this.usersRepository.findByIdOrThrow(userId);

    return this.userSessionService.startSession(updatedUser, 'pwd');
  }

  /** Password check of authenticated actions; failures count towards the account's password lock. */
  private async assertCurrentPassword(user: UserEntity, currentPassword: string): Promise<void> {
    if (!user.passwordHash) {
      throw new BadRequestException('This account uses external authentication. Password verification is unavailable.');
    }

    await this.throttle.assertNotLocked(user.id, 'password');

    const valid = await this.usersService.validatePassword(currentPassword, user.passwordHash);

    if (!valid) {
      await this.throttle.recordFailure(user.id, 'password');
      throw new UnauthorizedException('Current password is incorrect');
    }

    await this.throttle.recordSuccess(user.id, 'password');
  }

  /** Authenticator code check for enrollment / disabling (400 on failure, counted, replay-protected). */
  private async verifyAuthenticatorCodeOrThrow(user: UserEntity, code: string): Promise<void> {
    await this.throttle.assertNotLocked(user.id, 'second_factor');

    if (!(await this.acceptTotpCode(user, code))) {
      await this.throttle.recordFailure(user.id, 'second_factor');
      throw new BadRequestException('Invalid authenticator code');
    }

    await this.throttle.recordSuccess(user.id, 'second_factor');
  }

  /** Valid TOTP code of a step newer than the last accepted one (the step is recorded atomically). */
  private async acceptTotpCode(user: UserEntity, code: string): Promise<boolean> {
    if (!user.totpSecret) {
      return false;
    }

    const step = matchTotpCodeStep(code, user.totpSecret);

    if (step === null) {
      return false;
    }

    // `bigint` columns come back from pg as strings: compare numerically (the repository's compare-and-set is the
    // authoritative replay check either way).
    const lastUsedStep =
      user.totpLastUsedStep === null || user.totpLastUsedStep === undefined ? null : Number(user.totpLastUsedStep);

    if (lastUsedStep !== null && Number.isFinite(lastUsedStep) && step <= lastUsedStep) {
      return false;
    }

    return this.usersRepository.recordTotpStep(user.id, step);
  }

  /**
   * Second-factor check of login, step-up and app authorization. Without (or with an unusable) proof: 401
   * `codes.required` with `method` (preferred), `methods` and, when WebAuthn is offered, fresh `webauthn` request
   * options (an email code is sent when email is the preferred method). Wrong proof: 401 `codes.invalid` (counted
   * towards the second-factor lock) with the same fields.
   */
  private async enforceLogin2fa(
    user: UserEntity,
    proof: SecondFactorProof,
    codes: SecondFactorErrorCodes,
    purpose: SecondFactorPurpose,
  ): Promise<void> {
    const resolved = await this.resolveSecondFactors(user);

    if (resolved.webauthnBlocked) {
      throw new ServiceUnavailableException(WEBAUTHN_UNAVAILABLE_MESSAGE);
    }

    const { methods } = resolved;

    if (methods.length === 0) {
      return;
    }

    const method = this.pickSecondFactorMethod(methods, proof);

    if (!method) {
      await this.throwSecondFactorChallenge(user, methods, proof.method, codes.required, purpose, true);
    }

    await this.throttle.assertNotLocked(user.id, 'second_factor');

    let accepted: boolean;

    if (method === 'webauthn') {
      // Always verified (no client-controlled branch around the check): a missing assertion fails closed in
      // `verifyAuthentication`; without the WebAuthn service nothing is accepted.
      accepted = this.webAuthnService
        ? await this.webAuthnService.verifyAuthentication(user, proof.webauthn, purpose)
        : false;
    } else if (method === 'totp') {
      accepted = await this.acceptTotpCode(user, proof.code as string);
    } else if (method === 'backup_code') {
      accepted = !!this.backupCodesService && (await this.backupCodesService.consume(user.id, proof.code));

      if (accepted) {
        await this.notifyBackupCodeUsed(user);
      }
    } else {
      accepted = await this.consumeLogin2faEmailCode(user, proof.code as string, codes.invalid);
    }

    if (!accepted) {
      await this.throttle.recordFailure(user.id, 'second_factor');
      await this.throwSecondFactorChallenge(user, methods, method, codes.invalid, purpose, false);
    }

    await this.throttle.recordSuccess(user.id, 'second_factor');
  }

  /** The offered method `proof` answers, or null when it carries no usable proof for an offered method. */
  private pickSecondFactorMethod(methods: Login2faMethod[], proof: SecondFactorProof): Login2faMethod | null {
    const requested = proof.method;

    if (requested) {
      if (!methods.includes(requested)) {
        return null;
      }

      if (requested === 'webauthn') {
        return proof.webauthn ? 'webauthn' : null;
      }

      return proof.code ? requested : null;
    }

    if (proof.webauthn && methods.includes('webauthn')) {
      return 'webauthn';
    }

    if (proof.code) {
      // A backup code is recognizable by its length (10 characters, separator optional).
      if (methods.includes('backup_code') && normalizeBackupCode(proof.code)) {
        return 'backup_code';
      }

      if (methods.includes('totp')) {
        return 'totp';
      }

      if (methods.includes('email')) {
        return 'email';
      }
    }

    return null;
  }

  /** 401 asking for (`required`) or rejecting (`invalid`) a second factor; see {@link enforceLogin2fa}. */
  private async throwSecondFactorChallenge(
    user: UserEntity,
    methods: Login2faMethod[],
    requested: Login2faMethod | undefined,
    errorCode: string,
    purpose: SecondFactorPurpose,
    required: boolean,
  ): Promise<never> {
    let method = requested && methods.includes(requested) ? requested : methods[0];

    if (required && method === 'email') {
      try {
        await this.issueLogin2faEmailCode(user);
      } catch (error) {
        // Email quota reached (a code was sent moments ago and is used up): offer the next method (e.g. a backup
        // code) instead of a dead end. Without another method the 429 stands.
        const fallback = methods.find((candidate) => candidate !== 'email');

        if (!(error instanceof HttpException) || error.getStatus() !== HttpStatus.TOO_MANY_REQUESTS || !fallback) {
          throw error;
        }

        method = fallback;
      }
    }

    const webauthn: PublicKeyCredentialRequestOptionsJSON | null =
      methods.includes('webauthn') && this.webAuthnService
        ? await this.webAuthnService.createAuthenticationOptions(user, purpose)
        : null;

    throw new UnauthorizedException({
      message: required ? LOGIN_2FA_REQUIRED_MESSAGE : LOGIN_2FA_INVALID_MESSAGE,
      code: errorCode,
      method,
      methods,
      ...(webauthn ? { webauthn } : {}),
    });
  }

  private async resolveSecondFactors(user: UserEntity): Promise<ResolvedSecondFactors> {
    if (!user.passwordHash) {
      return { methods: [], webauthnBlocked: false, webauthnCredentialCount: 0 };
    }

    const webauthnCredentialCount = this.webAuthnService ? await this.webAuthnService.countCredentials(user.id) : 0;
    const webauthnUsable = webauthnCredentialCount > 0 && (this.webAuthnService?.isAvailable() ?? false);
    const totpEnabled = Boolean(user.totpEnabledAt && user.totpSecret);
    const strong: Login2faMethod[] = [
      ...(webauthnUsable ? ['webauthn' as const] : []),
      ...(totpEnabled ? ['totp' as const] : []),
    ];
    const backupCodes = this.backupCodesService ? await this.backupCodesService.countRemaining(user.id) : 0;
    const withBackupCodes = (methods: Login2faMethod[]): Login2faMethod[] =>
      methods.length > 0 && backupCodes > 0 ? [...methods, 'backup_code'] : methods;

    if (strong.length > 0) {
      return { methods: withBackupCodes(strong), webauthnBlocked: false, webauthnCredentialCount };
    }

    if (webauthnCredentialCount > 0) {
      // Only security keys, but WebAuthn is not configured: backup codes still work, email never does.
      return backupCodes > 0
        ? { methods: ['backup_code'], webauthnBlocked: false, webauthnCredentialCount }
        : { methods: [], webauthnBlocked: true, webauthnCredentialCount };
    }

    const emailRequired = isForceLogin2faEnabled() || Boolean(user.email2faEnabledAt);

    return {
      methods: withBackupCodes(emailRequired ? ['email'] : []),
      webauthnBlocked: false,
      webauthnCredentialCount,
    };
  }

  /** Methods shown to clients; a blocked WebAuthn-only account still reports `webauthn` (it cannot fall back). */
  private offeredMethods(resolved: ResolvedSecondFactors): Login2faMethod[] {
    return resolved.webauthnBlocked ? ['webauthn'] : resolved.methods;
  }

  private throwLogin2faInvalid(
    method: Login2faMethod,
    message: string = LOGIN_2FA_INVALID_MESSAGE,
    errorCode: string = LOGIN_2FA_INVALID_CODE,
  ): never {
    throw new UnauthorizedException({
      message,
      code: errorCode,
      method,
    });
  }

  /**
   * Emails a new login code. At most one per minute and five per hour per account: within the limit nothing is sent
   * and the code sent before stays valid.
   */
  private async issueLogin2faEmailCode(user: UserEntity): Promise<void> {
    if (!this.emailDispatcher) {
      throw new ServiceUnavailableException(
        'Two-factor email verification is temporarily unavailable. Please try again later.',
      );
    }

    if (!(await this.throttle.tryReserveEmail(user.id, 'second_factor_email'))) {
      const outstanding =
        !!user.login2faEmailToken &&
        !!user.login2faEmailTokenExpiresAt &&
        user.login2faEmailTokenExpiresAt.getTime() > Date.now();

      if (outstanding) {
        // The code mailed moments ago is still valid and unused: the caller can enter it.
        return;
      }

      // Only reached after the password (or session) was verified, so telling the caller does not leak anything.
      throw new HttpException(
        {
          message: 'A verification code was sent moments ago. Please wait a minute, then sign in again for a new code.',
          code: AUTH_THROTTLED_CODE,
          retryAfterSeconds: SECOND_FACTOR_EMAIL_RETRY_AFTER_SECONDS,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const { code, hash } = createConfirmationCode();
    const codeHash = await hash;
    const expiresAt = new Date(Date.now() + LOGIN_2FA_EMAIL_TOKEN_EXPIRY_MS);

    await this.usersRepository.update(user.id, {
      login2faEmailToken: codeHash,
      login2faEmailTokenExpiresAt: expiresAt,
    });

    // Keep in-memory copy for subsequent verify in the same request path when needed.
    user.login2faEmailToken = codeHash;
    user.login2faEmailTokenExpiresAt = expiresAt;

    try {
      await this.emailDispatcher.publishEmail({
        eventType: 'user.login_2fa_requested',
        to: user.email,
        templateKey: 'login-2fa',
        templateContext: { code },
        userId: user.id,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'email enqueue failed';

      this.logger.error(`Failed to enqueue login 2FA email: ${message}`);

      await this.usersRepository.update(user.id, {
        login2faEmailToken: null,
        login2faEmailTokenExpiresAt: null,
      });
      user.login2faEmailToken = null;
      user.login2faEmailTokenExpiresAt = null;
      await this.throttle.releaseEmail(user.id, 'second_factor_email').catch(() => undefined);

      throw new ServiceUnavailableException(
        'Two-factor email verification is temporarily unavailable. Please try again later.',
      );
    }
  }

  /**
   * Checks and consumes the emailed login code (single use). False for a wrong code; an expired code throws with a
   * hint to request a new one (not counted as a guess).
   */
  private async consumeLogin2faEmailCode(
    user: UserEntity,
    code: string,
    errorCode: string = LOGIN_2FA_INVALID_CODE,
    extraSet: Partial<Pick<UserEntity, 'email2faEnabledAt'>> = {},
  ): Promise<boolean> {
    if (!user.login2faEmailToken) {
      return false;
    }

    if (!user.login2faEmailTokenExpiresAt || user.login2faEmailTokenExpiresAt < new Date()) {
      this.throwLogin2faInvalid(
        'email',
        'Verification code has expired. Sign in again to receive a new code.',
        errorCode,
      );
    }

    const expectedTokenHash = user.login2faEmailToken;
    const valid = await validateConfirmationCode(code.toUpperCase(), expectedTokenHash);

    if (!valid) {
      return false;
    }

    return this.usersRepository.consumeLogin2faEmailToken(user.id, expectedTokenHash, extraSet);
  }

  private async notifyBackupCodeUsed(user: UserEntity): Promise<void> {
    const remaining = this.backupCodesService ? await this.backupCodesService.countRemaining(user.id) : 0;

    await this.sendSecurityEmail(user, 'user.backup_code_used', 'backup-code-used', { remaining });
  }

  /** Security notice by email; a failure is logged, never surfaced (the action itself already succeeded). */
  private async sendSecurityEmail(
    user: UserEntity,
    eventType: 'user.backup_code_used' | 'user.backup_codes_rotated',
    templateKey: 'backup-code-used' | 'backup-codes-rotated',
    templateContext: Record<string, unknown>,
  ): Promise<void> {
    if (!this.emailDispatcher) {
      return;
    }

    try {
      await this.emailDispatcher.publishEmail({
        eventType,
        to: user.email,
        templateKey,
        templateContext,
        userId: user.id,
      });
    } catch (error) {
      this.logger.error(
        `Failed to enqueue ${templateKey} email: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private requireWebAuthnService(): WebAuthnService {
    if (!this.webAuthnService) {
      throw new ServiceUnavailableException(WEBAUTHN_UNAVAILABLE_MESSAGE);
    }

    return this.webAuthnService;
  }

  private normalizeCredentialName(name: string): string {
    const normalized = (name ?? '').replace(/\s+/g, ' ').trim();

    if (normalized.length === 0 || normalized.length > 64) {
      throw new BadRequestException('Please enter a name of 1 to 64 characters.');
    }

    return normalized;
  }

  private toWebAuthnCredentialResponse(credential: {
    id: string;
    name: string;
    deviceType: 'singleDevice' | 'multiDevice';
    backedUp: boolean;
    transports?: string[] | null;
    createdAt: Date;
    lastUsedAt?: Date | null;
  }): WebAuthnCredentialResponseDto {
    return {
      id: credential.id,
      name: credential.name,
      deviceType: credential.deviceType,
      backedUp: credential.backedUp,
      transports: credential.transports ?? [],
      createdAt: credential.createdAt.toISOString(),
      lastUsedAt: credential.lastUsedAt ? credential.lastUsedAt.toISOString() : null,
    };
  }

  private async clearTotpFields(userId: string): Promise<void> {
    await this.usersRepository.update(userId, {
      totpSecret: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
    });
  }

  /** PAT-exchanged JWT (`amr: ['pat']`). Interactive sessions use {@link UserSessionService}. */
  private generateToken(user: UserEntity, options: GenerateTokenOptions): string {
    return this.jwtService.sign(
      {
        sub: user.id,
        email: user.email,
        roles: [user.role],
        amr: [options.amr],
        ...(options.amr === 'pat' && options.scopes ? { scopes: options.scopes, patId: options.patId } : {}),
        tv: user.tokenVersion ?? 0,
      },
      { expiresIn: PAT_JWT_EXPIRES_IN, jwtid: randomUUID() },
    );
  }
}
