import { CUSTOMER_REFERENCE_KINDS, type CustomerReferenceKind, CustomerTrustLevel } from '@decabill/profiles-api';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';

class ProfilePayload {
  @IsString()
  profileId!: string;
}

/** A profile of an account changed. Names, addresses and contact data are read through the API. */
class AccountProfilePayload extends ProfilePayload {
  @IsString()
  userId!: string;

  @IsOptional()
  @IsString()
  language!: string | null;

  /** What changed, for example `currency`. Missing when the form was saved. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  changed?: string[];
}

export class CustomerProfilePayload extends AccountProfilePayload {
  @IsOptional()
  @IsString()
  customerNumber!: string | null;
}

export class EmployeeProfilePayload extends AccountProfilePayload {
  @IsString()
  employeeNumber!: string;
}

export class SupplierProfilePayload extends ProfilePayload {
  @IsString()
  supplierNumber!: string;
}

/** The value is never part of it. */
export class SupplierCustomDataPayload extends ProfilePayload {
  @IsString()
  key!: string;
}

/** The value is never part of it. */
export class AccountCustomDataPayload extends SupplierCustomDataPayload {
  @IsString()
  userId!: string;
}

export class RoutingChangedPayload {
  @IsString()
  userId!: string;

  @IsArray()
  @IsString({ each: true })
  groups!: string[];
}

class TrustLevelPayload extends ProfilePayload {
  @IsIn(Object.values(CustomerTrustLevel))
  previousLevel!: CustomerTrustLevel;

  @IsIn(Object.values(CustomerTrustLevel))
  level!: CustomerTrustLevel;

  @IsInt()
  score!: number;
}

export class AccountTrustLevelPayload extends TrustLevelPayload {
  @IsString()
  userId!: string;
}

export class SupplierTrustLevelPayload extends TrustLevelPayload {
  @IsString()
  supplierNumber!: string;
}

export class CustomerReferenceData {
  @IsString()
  id!: string;

  @IsString()
  userId!: string;

  @IsIn(CUSTOMER_REFERENCE_KINDS)
  kind!: CustomerReferenceKind;

  @IsString()
  value!: string;

  @IsOptional()
  @IsString()
  issuedOn!: string | null;

  @IsOptional()
  @IsString()
  validUntil!: string | null;

  @IsBoolean()
  createdByAdmin!: boolean;
}

export class CustomerReferencePayload {
  @ValidateNested()
  @Type(() => CustomerReferenceData)
  customerReference!: CustomerReferenceData;
}
