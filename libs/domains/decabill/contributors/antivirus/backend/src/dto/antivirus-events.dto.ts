import { IsIn, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

/** Fields that all events of the add-on have. */
class AntivirusEventPayload {
  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  @IsString()
  addonKey!: string;

  @IsString()
  moduleKey!: string;

  @IsUUID()
  scanId!: string;

  @IsIn(['manual', 'scheduled'])
  kind!: string;

  @IsInt()
  infectedFiles!: number;
}

export class AntivirusScanPayload extends AntivirusEventPayload {
  @IsString()
  status!: string;

  @IsOptional()
  @IsInt()
  scannedFiles!: number | null;
}

/** A scan has found infected files. Names and paths stay in Decabill. */
export class AntivirusThreatPayload extends AntivirusEventPayload {}
