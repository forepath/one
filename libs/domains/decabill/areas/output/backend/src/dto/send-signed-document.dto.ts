import { DocumentDeliveryChannel, type SpooledDeliveryChannel } from '@decabill/output-api';
import { IsIn, IsOptional } from 'class-validator';

export class SendSignedDocumentDto {
  @IsOptional()
  @IsIn([DocumentDeliveryChannel.EMAIL, DocumentDeliveryChannel.LETTER])
  channel?: SpooledDeliveryChannel;
}
