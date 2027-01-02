import axios from 'axios';

export const DYNADOT_TEST_VALUES = { DYNADOT_API_KEY: 'key', DYNADOT_API_SECRET: 'secret' };
export const DYNADOT_TEST_CREDENTIALS = { strict: true, values: DYNADOT_TEST_VALUES };

export interface DynadotTestRequest {
  method: string;
  path: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

/** Answers by method and path, such as `GET /domains/example.com`; an answer with a status is an error. */
export function fakeDynadot(answers: Record<string, unknown>): DynadotTestRequest[] {
  const requests: DynadotTestRequest[] = [];

  jest.spyOn(axios, 'request').mockImplementation(async ({ method, url, data, headers }) => {
    const path = String(url).replace('https://api.dynadot.com/restful/v2', '');

    requests.push({
      method: String(method),
      path,
      body: data ? JSON.parse(data as string) : {},
      headers: headers as never,
    });
    const answer = answers[`${method} ${path.split('?')[0]}`] as { status?: number; message?: string } | undefined;

    return (
      answer?.status
        ? { status: answer.status, data: { code: answer.status, message: answer.message }, headers: {} }
        : { status: 200, data: { code: 200, message: 'Success', data: answer ?? {} }, headers: {} }
    ) as never;
  });

  return requests;
}
