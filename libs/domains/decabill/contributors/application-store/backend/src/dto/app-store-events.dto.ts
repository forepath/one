import { IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

/** An installed application. Never its values, outputs or secrets. */
export class AppInstallationPayload {
  @IsUUID()
  installationId!: string;

  /** Null in a swarm. */
  @IsOptional()
  @IsUUID()
  subscriptionId!: string | null;

  /** Null in a swarm. */
  @IsOptional()
  @IsUUID()
  itemId!: string | null;

  /** Only in a swarm. */
  @IsOptional()
  @IsUUID()
  swarmId?: string;

  @IsString()
  app!: string;

  @IsString()
  name!: string;

  @IsString()
  version!: string;

  /** Only for updates. */
  @IsOptional()
  @IsString()
  previousVersion?: string | null;

  /** What was done, `status` for an application that stopped working by itself. */
  @IsOptional()
  @IsString()
  operation?: string;

  /** Only for failures. */
  @IsOptional()
  @IsString()
  errorMessage?: string | null;

  /** Only when its version was taken back. */
  @IsOptional()
  @IsString()
  reason?: string | null;
}

/** A template repository that was read. */
export class AppRepositorySyncedPayload {
  @IsUUID()
  repositoryId!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  commit!: string | null;

  @IsInt()
  apps!: number;

  @IsInt()
  versions!: number;

  @IsInt()
  installable!: number;
}

/** A template repository that could not be read. */
export class AppRepositorySyncFailedPayload {
  @IsUUID()
  repositoryId!: string;

  @IsString()
  name!: string;

  @IsString()
  errorMessage!: string;
}
