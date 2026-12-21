import {
  canManageUserAccount,
  createConfirmationCode,
  IDENTITY_EMAIL_DISPATCHER,
  IDENTITY_NOTIFICATION_PUBLISHER,
  IDENTITY_STATISTICS_SERVICE,
  IDENTITY_USER_DELETION_GUARD,
  IIdentityEmailDispatcher,
  IIdentityNotificationPublisher,
  IIdentityStatisticsService,
  IIdentityUserDeletionGuard,
  USER_ACCOUNT_MANAGEMENT_FORBIDDEN_MESSAGE,
  USER_ROLE_ASSIGNMENT_FORBIDDEN_MESSAGE,
  UserEntity,
  UserRole,
} from '@forepath/identity/backend';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import { CreateUserDto } from '../dto/auth/create-user.dto';
import { UpdateUserDto } from '../dto/auth/update-user.dto';
import { UserResponseDto } from '../dto/auth/user-response.dto';
import { UsersRepository } from '../repositories/users.repository';

import { UserSessionService } from './user-session.service';
import { WebAuthnService } from './webauthn.service';

const BCRYPT_ROUNDS = 12;

/** Email confirmation codes expire after 24 hours. */
export const EMAIL_CONFIRMATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Role of the caller of an administrative user operation. `undefined` means a trusted internal caller
 * (e.g. public registration through {@link AuthService}); the users controller always passes the caller's role.
 */
export type UserManagementActorRole = UserRole | undefined;

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    @Optional()
    @Inject(IDENTITY_STATISTICS_SERVICE)
    private readonly statisticsService: IIdentityStatisticsService | null,
    @Optional()
    @Inject(IDENTITY_NOTIFICATION_PUBLISHER)
    private readonly notificationPublisher: IIdentityNotificationPublisher | null,
    @Optional()
    @Inject(IDENTITY_EMAIL_DISPATCHER)
    private readonly emailDispatcher: IIdentityEmailDispatcher | null,
    /** Ends sessions, app sessions and PATs on account lock / admin password reset (absent in minimal setups). */
    @Optional() private readonly userSessionService?: UserSessionService | null,
    /** WebAuthn credential counts and the admin reset (absent in minimal setups). */
    @Optional() private readonly webAuthnService?: WebAuthnService | null,
    @Optional()
    @Inject(IDENTITY_USER_DELETION_GUARD)
    private readonly deletionGuard?: IIdentityUserDeletionGuard | null,
  ) {}

  /** `webauthnCredentialCount` avoids a query per user when the caller already counted (list pages). */
  async mapToResponseDto(user: UserEntity, webauthnCredentialCount?: number): Promise<UserResponseDto> {
    const webauthnCount =
      webauthnCredentialCount ?? (this.webAuthnService ? await this.webAuthnService.countCredentials(user.id) : 0);

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      emailConfirmedAt: user.emailConfirmedAt?.toISOString(),
      lockedAt: user.lockedAt?.toISOString() ?? null,
      totpEnabled: Boolean(user.totpEnabledAt && user.totpSecret),
      email2faEnabled: Boolean(user.email2faEnabledAt),
      webauthnEnabled: webauthnCount > 0,
      webauthnCredentialCount: webauthnCount,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }

  async getUsersCount(): Promise<number> {
    return this.usersRepository.countByTenant();
  }

  async findAll(limit = 10, offset = 0, search?: string): Promise<UserResponseDto[]> {
    const users = await this.usersRepository.findAll(limit, offset, search);
    const webauthnCounts = this.webAuthnService
      ? await this.webAuthnService.countCredentialsByUserIds(users.map((u) => u.id))
      : new Map<string, number>();

    return Promise.all(users.map((u) => this.mapToResponseDto(u, webauthnCounts.get(u.id) ?? 0)));
  }

  async findOne(id: string): Promise<UserResponseDto> {
    const user = await this.usersRepository.findByIdForTenant(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.mapToResponseDto(user);
  }

  /**
   * Creates a password user. Whether it is the tenant's first user (admin, confirmed immediately) is decided
   * atomically with the insert, so concurrent registrations cannot both become admin.
   *
   * `emailConfirmed` / `sendConfirmationEmail` are admin-only options (public registration never passes them):
   * by default a non-first user is unconfirmed and receives a confirmation code.
   */
  async create(dto: CreateUserDto, actorRole?: UserManagementActorRole): Promise<UserResponseDto> {
    this.assertCanAssignRole(actorRole, dto.role);

    const existing = await this.usersRepository.findByEmail(dto.email);

    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const { user } = await this.usersRepository.createWithTenantBootstrap((first) => ({
      email: dto.email,
      passwordHash,
      // Managers only ever create regular users (never the tenant bootstrap admin).
      role: actorRole === UserRole.MANAGER ? UserRole.USER : (dto.role ?? (first ? UserRole.ADMIN : UserRole.USER)),
      emailConfirmedAt: first || dto.emailConfirmed === true ? new Date() : undefined,
      emailConfirmationToken: undefined,
    }));
    const role = user.role;

    this.statisticsService?.recordEntityCreated('user', user.id, { role }, undefined).catch(() => {
      /* fire and forget */
    });
    this.notificationPublisher?.publishUserCreated({
      id: user.id,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    });

    if (!user.emailConfirmedAt && dto.sendConfirmationEmail !== false) {
      const { code, hash } = createConfirmationCode();
      const codeHash = await hash;

      await this.usersRepository.update(user.id, {
        emailConfirmationToken: codeHash,
        emailConfirmationTokenExpiresAt: new Date(Date.now() + EMAIL_CONFIRMATION_TOKEN_TTL_MS),
      });
      await this.emailDispatcher?.publishEmail({
        eventType: 'user.email_confirmation_requested',
        to: user.email,
        templateKey: 'email-confirmation',
        templateContext: { code },
        userId: user.id,
      });
    }

    return this.mapToResponseDto(user);
  }

  async update(id: string, dto: UpdateUserDto, actorRole?: UserManagementActorRole): Promise<UserResponseDto> {
    const user = await this.usersRepository.findByIdForTenant(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);
    this.assertCanAssignRole(actorRole, dto.role);

    const emailChanged = dto.email && dto.email.toLowerCase() !== user.email;

    if (emailChanged) {
      const existing = await this.usersRepository.findByEmail(dto.email);

      if (existing) {
        throw new ConflictException('User with this email already exists');
      }
    }

    const updateData: Partial<UserEntity> = {};

    if (dto.email !== undefined) updateData.email = dto.email;

    if (dto.role !== undefined) updateData.role = dto.role;

    if (dto.password) {
      updateData.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    }

    let confirmationCode: string | undefined;

    if (emailChanged && dto.email) {
      if (dto.emailConfirmed === true) {
        updateData.emailConfirmedAt = new Date();
        updateData.emailConfirmationToken = null as unknown as string;
      } else if (dto.sendConfirmationEmail === false) {
        // Unconfirmed until an admin confirms it; no code exists, so the old address's code cannot be reused.
        updateData.emailConfirmedAt = null as unknown as Date;
        updateData.emailConfirmationToken = null as unknown as string;
      } else {
        const { code, hash } = createConfirmationCode();
        const codeHash = await hash;

        updateData.emailConfirmedAt = null as unknown as Date;
        updateData.emailConfirmationToken = codeHash;
        updateData.emailConfirmationTokenExpiresAt = new Date(Date.now() + EMAIL_CONFIRMATION_TOKEN_TTL_MS);
        confirmationCode = code;
      }
    }

    const updated = await this.usersRepository.update(id, updateData);

    // Password or role changes invalidate outstanding JWTs via tokenVersion; a password set by an administrator also
    // ends the user's sessions and app sessions (PATs stay, like on a self-service password change).
    if (dto.password && this.userSessionService) {
      await this.userSessionService.invalidateUserSessions(id, 'credentials', 'password_changed');
    } else if (dto.password || (dto.role !== undefined && dto.role !== user.role)) {
      await this.usersRepository.incrementTokenVersion(id);
    }

    this.statisticsService?.recordEntityUpdated('user', id, { role: updated.role }, undefined).catch(() => {
      /* fire and forget */
    });
    this.notificationPublisher?.publishUserUpdated({
      id: updated.id,
      email: updated.email,
      role: updated.role,
      updatedAt: updated.updatedAt.toISOString(),
    });

    if (emailChanged && dto.email && confirmationCode) {
      await this.emailDispatcher?.publishEmail({
        eventType: 'user.email_confirmation_requested',
        to: dto.email,
        templateKey: 'email-confirmation',
        templateContext: { code: confirmationCode },
        userId: updated.id,
      });
    }

    return this.mapToResponseDto(updated);
  }

  async remove(id: string, requestingUserId?: string, actorRole?: UserManagementActorRole): Promise<void> {
    const user = await this.usersRepository.findByIdForTenant(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);
    await this.deletionGuard?.assertCanDeleteUser(user.id);

    this.statisticsService?.recordEntityDeleted('user', id, requestingUserId).catch(() => {
      /* fire and forget */
    });
    this.notificationPublisher?.publishUserDeleted({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    await this.usersRepository.remove(id);
  }

  async lockUser(
    targetUserId: string,
    actingUserId?: string,
    actorRole?: UserManagementActorRole,
  ): Promise<UserResponseDto> {
    if (actingUserId && actingUserId === targetUserId) {
      throw new BadRequestException('You cannot lock your own account');
    }

    const user = await this.usersRepository.findByIdForTenant(targetUserId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);

    const updated = await this.usersRepository.update(targetUserId, { lockedAt: new Date() });

    // Locking ends everything the account holds: sessions, app sessions and personal access tokens.
    await this.userSessionService?.invalidateUserSessions(targetUserId, 'all', 'account_locked');
    this.publishUserStateChanged(updated, 'locked');

    return this.mapToResponseDto(updated);
  }

  async unlockUser(
    targetUserId: string,
    actingUserId?: string,
    actorRole?: UserManagementActorRole,
  ): Promise<UserResponseDto> {
    if (actingUserId && actingUserId === targetUserId) {
      throw new BadRequestException('You cannot unlock your own account');
    }

    const user = await this.usersRepository.findByIdForTenant(targetUserId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);

    const updated = await this.usersRepository.update(targetUserId, { lockedAt: null });

    this.publishUserStateChanged(updated, 'unlocked');

    return this.mapToResponseDto(updated);
  }

  /**
   * Admin: signs the account out everywhere (interactive sessions and app sessions; access JWTs are re-issued via
   * the token version). Personal access tokens stay valid; locking the account revokes those too.
   */
  async revokeSessions(
    targetUserId: string,
    actingUserId?: string,
    actorRole?: UserManagementActorRole,
  ): Promise<{ message: string }> {
    if (actingUserId && actingUserId === targetUserId) {
      throw new BadRequestException('You cannot sign out your own account everywhere from here');
    }

    const user = await this.usersRepository.findByIdForTenant(targetUserId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);

    if (this.userSessionService) {
      await this.userSessionService.invalidateUserSessions(user.id, 'credentials', 'admin_revoked');
    } else {
      await this.usersRepository.incrementTokenVersion(user.id);
    }

    this.publishUserStateChanged(user, 'sessions_revoked');

    return { message: 'All sessions of the user were ended.' };
  }

  /**
   * Admin: mark the user's email as confirmed without a code (e.g. accounts managed on the user's behalf).
   * Clears any outstanding confirmation code. Idempotent for already confirmed users.
   */
  async confirmEmail(targetUserId: string, actorRole?: UserManagementActorRole): Promise<UserResponseDto> {
    const user = await this.usersRepository.findByIdForTenant(targetUserId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);

    if (user.emailConfirmedAt) {
      return this.mapToResponseDto(user);
    }

    const updated = await this.usersRepository.update(user.id, {
      emailConfirmedAt: new Date(),
      emailConfirmationToken: null as unknown as string,
    });

    this.statisticsService?.recordEntityUpdated('user', updated.id, { role: updated.role }, undefined).catch(() => {
      /* fire and forget */
    });
    this.notificationPublisher?.publishUserUpdated({
      id: updated.id,
      email: updated.email,
      role: updated.role,
      updatedAt: updated.updatedAt.toISOString(),
    });

    return this.mapToResponseDto(updated);
  }

  async clearTotp(targetUserId: string, actorRole?: UserManagementActorRole): Promise<{ message: string }> {
    const user = await this.usersRepository.findByIdForTenant(targetUserId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);

    await this.usersRepository.update(user.id, {
      totpSecret: null,
      totpEnabledAt: null,
      totpLastUsedStep: null,
    });

    if (this.userSessionService) {
      await this.userSessionService.invalidateUserSessions(user.id, 'interactive', 'second_factor_changed');
    } else {
      await this.usersRepository.incrementTokenVersion(user.id);
    }

    this.publishUserStateChanged(user, 'totp_reset');

    return { message: 'Authenticator two-factor authentication removed for user.' };
  }

  /**
   * Removes every security key / passkey of a user (admin reset). Ends the user's interactive sessions; with email 2FA
   * forced the user falls back to email codes, like after an authenticator reset.
   */
  async clearWebAuthn(targetUserId: string, actorRole?: UserManagementActorRole): Promise<{ message: string }> {
    const user = await this.usersRepository.findByIdForTenant(targetUserId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    this.assertCanManageAccount(actorRole, user);

    if (!this.webAuthnService) {
      throw new BadRequestException('Security keys are not supported by this server.');
    }

    await this.webAuthnService.removeAllCredentials(user.id);

    if (this.userSessionService) {
      await this.userSessionService.invalidateUserSessions(user.id, 'interactive', 'second_factor_changed');
    } else {
      await this.usersRepository.incrementTokenVersion(user.id);
    }

    this.publishUserStateChanged(user, 'webauthn_reset');

    return { message: 'Security keys and passkeys removed for user.' };
  }

  /**
   * `user.updated` for account state changes (lock, unlock, authenticator reset, security key reset, sessions
   * revoked). The email is
   * never included.
   */
  private publishUserStateChanged(
    user: UserEntity,
    change: 'locked' | 'unlocked' | 'totp_reset' | 'webauthn_reset' | 'sessions_revoked',
  ): void {
    this.notificationPublisher?.publishUserUpdated({
      id: user.id,
      role: user.role,
      changed: [change],
      updatedAt: new Date().toISOString(),
    });
  }

  /** Managers may only manage regular user accounts; admins (and trusted internal callers) any account. */
  private assertCanManageAccount(actorRole: UserManagementActorRole, target: UserEntity): void {
    if (actorRole !== undefined && !canManageUserAccount(actorRole, target.role)) {
      throw new ForbiddenException(USER_ACCOUNT_MANAGEMENT_FORBIDDEN_MESSAGE);
    }
  }

  /** Only admins (and trusted internal callers) may grant roles other than `user`; managers only `user`. */
  private assertCanAssignRole(actorRole: UserManagementActorRole, role: UserRole | undefined): void {
    if (actorRole === undefined || actorRole === UserRole.ADMIN) {
      return;
    }

    if (actorRole === UserRole.MANAGER && (role === undefined || role === UserRole.USER)) {
      return;
    }

    throw new ForbiddenException(USER_ROLE_ASSIGNMENT_FORBIDDEN_MESSAGE);
  }

  async validatePassword(plainPassword: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plainPassword, hash);
  }
}
