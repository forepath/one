import { IsString, MaxLength } from 'class-validator';

export class UpsertSettingDto {
  @IsString({ message: 'value must be a string' })
  @MaxLength(65536, { message: 'value must be at most 65536 characters' })
  value!: string;
}
