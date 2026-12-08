import { IsBoolean, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

/** Create / replace a saved delivery address. Required: recipient, street, postal code, city, country. */
export class DeliveryAddressDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'Recipient name is required' })
  @MaxLength(255)
  recipientName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  company?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'Address line 1 is required' })
  @MaxLength(255)
  addressLine1!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  addressLine2?: string | null;

  @IsString()
  @IsNotEmpty({ message: 'Postal code is required' })
  @MaxLength(30)
  postalCode!: string;

  @IsString()
  @IsNotEmpty({ message: 'City is required' })
  @MaxLength(255)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  state?: string | null;

  @IsString()
  @Length(2, 2, { message: 'Country must be ISO 3166-1 alpha-2' })
  @Matches(/^[A-Za-z]{2}$/, { message: 'Country must be ISO 3166-1 alpha-2' })
  country!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  /** Make this the default delivery address (the first saved address always becomes the default). */
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export interface DeliveryAddressResponseDto {
  id: string;
  label: string | null;
  recipientName: string;
  company: string | null;
  addressLine1: string;
  addressLine2: string | null;
  postalCode: string;
  city: string;
  state: string | null;
  country: string;
  phone: string | null;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeliveryAddressesResponseDto {
  items: DeliveryAddressResponseDto[];
  /** A default delivery address exists (required to order articles and plans that ship articles). */
  isComplete: boolean;
}
