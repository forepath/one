import type { ConfirmPackageRequest } from '@forepath/packages-api';
import { Matches } from 'class-validator';

export class ConfirmPackageDto implements ConfirmPackageRequest {
  @Matches(/^[0-9a-f]{64}$/)
  checksum!: string;
}
