import type { RegistrarContact } from '@forepath/decabill/backend/util-contributor-host';
import axios from 'axios';

import type { OpsValue } from '../types/opensrs-xml.types';
import { buildOpsRequest, parseOpsResponse } from '../utils/opensrs-xml.utils';

export const OPENSRS_TEST_CREDENTIALS = { strict: true, values: { OPENSRS_USERNAME: 'shop', OPENSRS_API_KEY: 'key' } };
export const OPENSRS_TEST_OWNER: RegistrarContact = {
  type: 'person',
  firstName: 'Ada',
  lastName: 'O<&>',
  street: 'Street 1',
  postalCode: '10115',
  city: 'Berlin',
  countryCode: 'DE',
  phone: '+4930123456',
  email: 'ada@example.com',
};

export interface OpenSrsTestRequest {
  action: string;
  object: string;
  attributes: Record<string, OpsValue>;
  url: string;
  headers: Record<string, string>;
  raw: string;
}

export type OpenSrsTestHandlers = Record<string, (request: OpenSrsTestRequest) => unknown>;

export function opsAnswer(attributes: Record<string, OpsValue>, code = '200', success = '1', text = 'ok'): unknown {
  const body = buildOpsRequest('reply', 'x', attributes).replace(
    '<item key="protocol">XCP</item>',
    `<item key="protocol">XCP</item><item key="is_success">${success}</item><item key="response_code">${code}</item><item key="response_text">${text}</item>`,
  );

  return { status: 200, headers: {}, data: body };
}

/** Answers by action. Actions without a handler are refused. */
export function fakeOpenSrs(handlers: OpenSrsTestHandlers): OpenSrsTestRequest[] {
  const requests: OpenSrsTestRequest[] = [];

  jest.spyOn(axios, 'request').mockImplementation(async ({ url, data, headers }) => {
    const block = parseOpsResponse(data as string) as unknown as OpenSrsTestRequest;
    const request = { ...block, url: String(url), headers: headers as never, raw: data as string };

    requests.push(request);

    return (handlers[block.action]?.(request) ?? opsAnswer({}, '400', '0', 'unknown')) as never;
  });

  return requests;
}
