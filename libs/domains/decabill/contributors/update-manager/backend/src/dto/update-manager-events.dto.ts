import { IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

/** A task on a server has ended. Names of packages and the output stay in Decabill. */
export class UpdateManagerRunPayload {
  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  @IsUUID()
  runId!: string;

  @IsString()
  addonKey!: string;

  @IsString()
  moduleKey!: string;

  @IsString()
  action!: string;

  @IsOptional()
  @IsString()
  manager!: string | null;

  @IsInt()
  packageCount!: number;

  /** `null`: the task was lost, stopped or could not be followed to its end. */
  @IsOptional()
  @IsInt()
  exitCode!: number | null;
}
