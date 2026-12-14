import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** Deploy options of create, update and redeploy. */
export class ContainerManagerComposeDeployOptionsDto {
  /** Pull newer images before starting. */
  @IsOptional()
  @IsBoolean()
  pull?: boolean;

  /** Recreate anonymous volumes instead of reusing their data (`--renew-anon-volumes`). */
  @IsOptional()
  @IsBoolean()
  renewVolumes?: boolean;
}

/** Update: the compose file and `.env` (empty: no `.env`). */
export class ContainerManagerComposeSaveDto extends ContainerManagerComposeDeployOptionsDto {
  @IsString()
  @MaxLength(131_072)
  composeYaml!: string;

  @IsOptional()
  @IsString()
  @MaxLength(65_536)
  env?: string;
}

/** Create: a new project in `/opt/compose/<name>`. */
export class ContainerManagerComposeCreateDto extends ContainerManagerComposeSaveDto {
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9_-]{0,62}$/)
  name!: string;
}
