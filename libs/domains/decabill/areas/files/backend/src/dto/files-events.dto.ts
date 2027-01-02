import { IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

/** A file was stored. Its name and its place stay in Decabill. */
export class FileCreatedPayload {
  @IsString()
  tenantId!: string;

  @IsUUID()
  fileId!: string;

  /** Kind of file, for example `customerInvoices`. */
  @IsString()
  scope!: string;

  @IsOptional()
  @IsString()
  sha256!: string | null;

  @IsOptional()
  @IsInt()
  byteSize!: number | null;
}
