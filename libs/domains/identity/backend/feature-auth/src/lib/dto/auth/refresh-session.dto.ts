import { IsOptional, IsString, MaxLength } from 'class-validator';

/** `POST /auth/refresh`: the refresh token travels in the body only with `X-Session-Transport: body` (desktop apps). */
export class RefreshSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  refresh_token?: string;
}
