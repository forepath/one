import { UPSTREAM_LOG_MESSAGE_MAX_LENGTH, describeUpstreamFailure } from './upstream-error-log.utils';

describe('describeUpstreamFailure', () => {
  it('logs status and a single-line message', () => {
    expect(describeUpstreamFailure('https://m.example.com/api/agents', 404, 'Agent\nnot found')).toBe(
      'Request to https://m.example.com/api/agents failed (HTTP 404): Agent not found',
    );
  });

  it('truncates long messages and redacts query values', () => {
    const line = describeUpstreamFailure('https://m.example.com/api/x?token=secret', 500, 'x'.repeat(1000));

    expect(line).not.toContain('secret');
    expect(line.length).toBeLessThan(UPSTREAM_LOG_MESSAGE_MAX_LENGTH + 120);
  });

  it('ignores non-string payloads instead of dumping them', () => {
    expect(describeUpstreamFailure('https://m.example.com', undefined, { password: 'p' })).toBe(
      'Request to https://m.example.com failed (HTTP unknown)',
    );
  });
});
