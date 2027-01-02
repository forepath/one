import { IsUUID } from 'class-validator';

import { CustomerProfileDto } from './customer-profile.dto';

export class CreateAdminCustomerProfileDto extends CustomerProfileDto {
  @IsUUID('4', { message: 'User ID must be a valid UUID' })
  userId!: string;
}
