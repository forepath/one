import { IsIn, IsOptional } from 'class-validator';

export class PrintCaseFileDto {
  @IsOptional()
  @IsIn(['pdf', 'json'])
  kind?: 'pdf' | 'json';
}
