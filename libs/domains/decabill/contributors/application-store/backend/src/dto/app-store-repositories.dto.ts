import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AppStoreRepositoryCreateDto {
  @IsString()
  @Matches(/^[a-z][a-z0-9-]{0,63}$/)
  name!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(512)
  url!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/)
  ref!: string;

  /** Ed25519 public keys (PEM). */
  @IsString()
  @MaxLength(8192)
  publicKeys!: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** List the repository's apps publicly (`GET /contributor/addon/application-store/public-apps`). */
  @IsOptional()
  @IsBoolean()
  publicListing?: boolean;

  /** App names listed publicly; null: all of them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/, { each: true })
  publicApps?: string[] | null;
}

export class AppStoreRepositoryChangeDto {
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(512)
  url?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/)
  ref?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8192)
  publicKeys?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** List the repository's apps publicly (`GET /contributor/addon/application-store/public-apps`). */
  @IsOptional()
  @IsBoolean()
  publicListing?: boolean;

  /** App names listed publicly; null: all of them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/, { each: true })
  publicApps?: string[] | null;
}

export interface AppStoreRepositoryDto {
  id: string;
  name: string;
  url: string;
  ref: string;
  publicKeys: string;
  /** Keys come from the settings (default repository with keys configured there). */
  keysFromSettings: boolean;
  trusted: boolean;
  isDefault: boolean;
  enabled: boolean;
  publicListing: boolean;
  publicApps: string[] | null;
  /** Names of every app (not ingress) of the repository, to pick the public ones from. */
  appNames: string[];
  status: string;
  error: string | null;
  resolvedCommit: string | null;
  keyFingerprint: string | null;
  transport: string | null;
  generatedAt: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  apps: number;
  versions: number;
  installable: number;
}
