import { BadRequestException, type PipeTransform } from '@nestjs/common';

/** Provider record ids: opaque, but never anything that could alter a provider URL. */
export class DnsRecordIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
      throw new BadRequestException('Invalid record id');
    }

    return value;
  }
}
