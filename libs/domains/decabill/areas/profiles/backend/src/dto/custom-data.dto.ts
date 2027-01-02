import { IsString, Length, Matches, MaxLength } from 'class-validator';

/** A value that staff adds to a customer, a supplier or an employee, for example a number in another system. */
export class AddCustomDataDto {
  @IsString()
  @Length(1, 64)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'Key must contain only letters, numbers, dots, underscores, or hyphens',
  })
  key!: string;

  @IsString()
  @MaxLength(4096)
  value!: string;
}

export class UpdateCustomDataDto {
  @IsString()
  @MaxLength(4096)
  value!: string;
}
