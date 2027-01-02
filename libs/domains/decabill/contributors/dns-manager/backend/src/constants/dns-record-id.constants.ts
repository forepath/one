import type { PipeTransform } from '@nestjs/common';

import { checkDnsRecordId } from '../utils/dns-record-id.utils';

/** Checks the id of a record in the path of a request. */
export const DNS_RECORD_ID: PipeTransform<string, string> = { transform: checkDnsRecordId };
