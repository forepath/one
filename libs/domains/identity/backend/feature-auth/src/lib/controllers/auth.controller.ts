import { Public } from '@forepath/identity/backend';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Request, Response } from 'express';

import { RequirePasswordSession } from '../decorators/require-scopes.decorator';
import { ChangePasswordDto } from '../dto/auth/change-password.dto';
import { ConfirmEmailDto } from '../dto/auth/confirm-email.dto';
import { ConfirmTotpDto } from '../dto/auth/confirm-totp.dto';
import { CurrentPasswordDto } from '../dto/auth/current-password.dto';
import { DisableTotpDto } from '../dto/auth/disable-totp.dto';
import { EnableEmail2faDto } from '../dto/auth/enable-email-2fa.dto';
import { LoginDto } from '../dto/auth/login.dto';
import { LogoutDto } from '../dto/auth/logout.dto';
import { RegisterDto } from '../dto/auth/register.dto';
import { RequestPasswordResetDto } from '../dto/auth/request-password-reset.dto';
import { ResetPasswordDto } from '../dto/auth/reset-password.dto';
import {
  BeginWebAuthnRegistrationDto,
  GenerateBackupCodesDto,
  CompleteWebAuthnRegistrationDto,
  RemoveWebAuthnCredentialDto,
  RenameWebAuthnCredentialDto,
} from '../dto/auth/webauthn.dto';
import { UsersAuthGuard, type AuthenticatedUsersRequestUser } from '../guards/users-auth.guard';
import { AuthService, toSecondFactorProof } from '../services/auth.service';
import { applySessionTransport, clearRefreshCookie } from '../utils/session-transport.util';

interface RequestWithUser extends Request {
  user?: AuthenticatedUsersRequestUser;
}

/** Stricter than the global limiter: bcrypt compare is expensive on these routes. */
const AUTH_SECRET_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
/** Routes that send email or create accounts: tighter still (per client address; per-account limits apply too). */
const AUTH_EMAIL_THROTTLE = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public({ reason: 'Part of the sign-in', protectedBy: 'password, second factor and request limit' })
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { session, ...body } = await this.authService.login(dto.email, dto.password, toSecondFactorProof(dto));

    return applySessionTransport(req, res, session, body);
  }

  /** Answers 409 for an existing email (the console relies on it); rate limited per client address. */
  @Public({ reason: 'New users create their account', protectedBy: 'confirmation by email and request limit' })
  @Throttle(AUTH_EMAIL_THROTTLE)
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto.email, dto.password);
  }

  @Public({ reason: 'New users confirm their address', protectedBy: 'one-time code and request limit' })
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('confirm-email')
  @HttpCode(HttpStatus.OK)
  async confirmEmail(@Body() dto: ConfirmEmailDto) {
    return this.authService.confirmEmail(dto.email, dto.code);
  }

  @Public({
    reason: 'Users who forgot their password cannot sign in',
    protectedBy: 'the same answer for unknown addresses, and request limit',
  })
  @Throttle(AUTH_EMAIL_THROTTLE)
  @Post('request-password-reset')
  @HttpCode(HttpStatus.OK)
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Public({ reason: 'Users who forgot their password cannot sign in', protectedBy: 'one-time code and request limit' })
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.email, dto.code, dto.newPassword);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Get('2fa')
  async getTwoFactorStatus(@Req() req: RequestWithUser) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    return this.authService.getTwoFactorStatus(userId);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('2fa/email/enable')
  @HttpCode(HttpStatus.OK)
  async enableEmail2fa(@Body() dto: EnableEmail2faDto, @Req() req: RequestWithUser) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    return this.authService.beginOrConfirmEmail2fa(userId, dto.code);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Delete('2fa/email')
  @HttpCode(HttpStatus.OK)
  async disableEmail2fa(
    @Body() dto: CurrentPasswordDto,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    const { session, ...body } = await this.authService.disableEmail2fa(userId, dto.currentPassword);

    return applySessionTransport(req, res, session, body);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('2fa/totp/setup')
  @HttpCode(HttpStatus.OK)
  async setupTotp(@Body() dto: CurrentPasswordDto, @Req() req: RequestWithUser) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    return this.authService.setupTotp(userId, dto.currentPassword);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('2fa/totp/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmTotp(
    @Body() dto: ConfirmTotpDto,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    const { session, ...body } = await this.authService.confirmTotp(userId, dto.code);

    return applySessionTransport(req, res, session, body);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Delete('2fa/totp')
  @HttpCode(HttpStatus.OK)
  async disableTotp(
    @Body() dto: DisableTotpDto,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    const { session, ...body } = await this.authService.disableTotp(userId, dto.code, dto.currentPassword);

    return applySessionTransport(req, res, session, body);
  }

  /**
   * Creates (or rotates) the backup codes and returns them once. The first batch right after sign-in needs no further
   * proof; otherwise the current password and a current second factor.
   */
  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('2fa/backup-codes')
  @HttpCode(HttpStatus.OK)
  async generateBackupCodes(@Body() dto: GenerateBackupCodesDto, @Req() req: RequestWithUser) {
    return this.authService.generateBackupCodes(
      { id: this.requireUserId(req), sid: req.user?.sid },
      { currentPassword: dto.currentPassword, ...toSecondFactorProof(dto) },
    );
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Get('2fa/webauthn/credentials')
  async listWebAuthnCredentials(@Req() req: RequestWithUser) {
    return this.authService.listWebAuthnCredentials(this.requireUserId(req));
  }

  /** Creation options for a new security key / passkey (password, plus the current second factor if strong). */
  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('2fa/webauthn/registration/options')
  @HttpCode(HttpStatus.OK)
  async beginWebAuthnRegistration(@Body() dto: BeginWebAuthnRegistrationDto, @Req() req: RequestWithUser) {
    return this.authService.beginWebAuthnRegistration(
      this.requireUserId(req),
      dto.currentPassword,
      toSecondFactorProof(dto),
    );
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('2fa/webauthn/registration')
  @HttpCode(HttpStatus.OK)
  async completeWebAuthnRegistration(
    @Body() dto: CompleteWebAuthnRegistrationDto,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, ...body } = await this.authService.completeWebAuthnRegistration(
      this.requireUserId(req),
      dto.name,
      dto.response as unknown as RegistrationResponseJSON,
    );

    return applySessionTransport(req, res, session, body);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Patch('2fa/webauthn/credentials/:id')
  async renameWebAuthnCredential(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RenameWebAuthnCredentialDto,
    @Req() req: RequestWithUser,
  ) {
    return this.authService.renameWebAuthnCredential(this.requireUserId(req), id, dto.name);
  }

  /** Requires the current password and a current second factor. */
  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Delete('2fa/webauthn/credentials/:id')
  @HttpCode(HttpStatus.OK)
  async removeWebAuthnCredential(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RemoveWebAuthnCredentialDto,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, ...body } = await this.authService.removeWebAuthnCredential(
      this.requireUserId(req),
      id,
      dto.currentPassword,
      toSecondFactorProof(dto),
    );

    return applySessionTransport(req, res, session, body);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Throttle(AUTH_SECRET_THROTTLE)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    if (dto.newPassword !== dto.newPasswordConfirmation) {
      throw new BadRequestException('New password and confirmation do not match');
    }

    const { session, ...body } = await this.authService.changePassword(
      userId,
      dto.currentPassword,
      dto.newPassword,
      dto.newPasswordConfirmation,
    );

    return applySessionTransport(req, res, session, body);
  }

  @RequirePasswordSession()
  @UseGuards(UsersAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: LogoutDto, @Req() req: RequestWithUser, @Res({ passthrough: true }) res: Response) {
    const user = req.user;

    if (!user?.id) {
      throw new BadRequestException('User not authenticated');
    }

    await this.authService.logout(user.id, {
      invalidateAllSessions: dto.invalidateAllSessions === true,
      sessionId: user.sid,
      jti: user.jti,
      tokenExpiresAt: user.exp ? new Date(user.exp * 1000) : undefined,
    });
    clearRefreshCookie(req, res);
  }

  private requireUserId(req: RequestWithUser): string {
    const userId = req.user?.id;

    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    return userId;
  }
}
