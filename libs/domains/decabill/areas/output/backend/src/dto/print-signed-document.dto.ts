import { IsIn, IsOptional } from 'class-validator';

/** `final` is the signed PDF, `content` the one that was sent to the signers. */
export class PrintSignedDocumentDto {
  @IsOptional()
  @IsIn(['final', 'content'])
  document?: 'final' | 'content';
}
