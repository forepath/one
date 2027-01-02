import { BadRequestException, NotFoundException } from '@nestjs/common';

import {
  createAgentManagerError,
  isTimeout,
  messageOf,
  readRequestTimeout,
  urlOf,
} from './agent-manager-answers.utils';

describe('agent manager answers', () => {
  it('builds the address with and without a slash at the end of the endpoint', () => {
    expect(urlOf({ endpoint: 'https://manager.test/' }, '/agents')).toBe('https://manager.test/api/agents');
    expect(urlOf({ endpoint: 'https://manager.test/sub' }, '/agents')).toBe('https://manager.test/sub/api/agents');
  });

  it('reads the message only where there is one', () => {
    expect(messageOf({ message: 'taken' })).toBe('taken');
    expect(messageOf('<html>')).toBeUndefined();
    expect(messageOf(null)).toBeUndefined();
  });

  it('passes 400 and 404 on as they are, and puts other statuses into words', () => {
    expect(createAgentManagerError(404, 'gone')).toEqual(new NotFoundException('gone'));
    expect(createAgentManagerError(400, 'wrong')).toEqual(new BadRequestException('wrong'));
    expect(createAgentManagerError(401, 'no')).toEqual(new BadRequestException('Request failed: no'));
    expect(createAgentManagerError(401, 'no', { plainMessages: true })).toEqual(new BadRequestException('no'));
  });

  it('knows a timeout by its code or its message', () => {
    expect(isTimeout({ code: 'ECONNABORTED', message: '' })).toBe(true);
    expect(isTimeout({ message: 'timeout of 5ms exceeded' })).toBe(true);
    expect(isTimeout({ code: 'ECONNREFUSED', message: 'refused' })).toBe(false);
  });

  describe('readRequestTimeout', () => {
    const before = process.env.REQUEST_TIMEOUT;

    afterEach(() => {
      if (before === undefined) delete process.env.REQUEST_TIMEOUT;
      else process.env.REQUEST_TIMEOUT = before;
    });

    it('uses the value of the operator, otherwise that of the caller', () => {
      delete process.env.REQUEST_TIMEOUT;
      expect(readRequestTimeout(60_000)).toBe(60_000);

      process.env.REQUEST_TIMEOUT = '1500';
      expect(readRequestTimeout(60_000)).toBe(1500);
    });
  });
});
