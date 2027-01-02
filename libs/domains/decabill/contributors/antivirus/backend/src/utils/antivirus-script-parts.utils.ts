import { ANTIVIRUS_UUID_PATTERN } from '../constants/antivirus.constants';

export function assertAntivirusId(value: string): void {
  if (!ANTIVIRUS_UUID_PATTERN.test(value)) {
    throw new Error('Invalid id');
  }
}
