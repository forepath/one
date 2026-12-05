import {
  isIgnoredIncomingRequestPath,
  normalizeRequestPathname,
  RedactingSpanExporter,
  redactUrlSpanAttributes,
} from './otel-span-redaction';

describe('redactUrlSpanAttributes', () => {
  it('redacts query values in full URL attributes and keeps names', () => {
    const attributes = redactUrlSpanAttributes({
      'url.full': 'https://api.example.com/files/1?token=abc&download=1',
      'http.url': 'https://user:pass@api.example.com/cb?code=xyz',
    });

    expect(attributes['url.full']).toBe('https://api.example.com/files/1?token=REDACTED&download=REDACTED');
    expect(attributes['http.url']).toBe('https://REDACTED@api.example.com/cb?code=REDACTED');
  });

  it('redacts the query of http.target and url.query', () => {
    const attributes = redactUrlSpanAttributes({
      'http.target': '/api/auth/callback?code=secret&state=s1',
      'url.query': 'email=a%40b.example&page=2',
    });

    expect(attributes['http.target']).toBe('/api/auth/callback?code=REDACTED&state=REDACTED');
    expect(attributes['url.query']).toBe('email=REDACTED&page=REDACTED');
  });

  it('leaves paths without a query, other attributes and non-strings untouched', () => {
    const attributes = redactUrlSpanAttributes({
      'url.path': '/api/clients',
      'http.target': '/api/clients',
      'server.address': 'api.example.com',
      'http.status_code': 200,
    });

    expect(attributes).toEqual({
      'url.path': '/api/clients',
      'http.target': '/api/clients',
      'server.address': 'api.example.com',
      'http.status_code': 200,
    });
  });
});

describe('RedactingSpanExporter', () => {
  it('redacts span attributes before delegating', () => {
    const delegate = {
      export: jest.fn(),
      shutdown: jest.fn().mockResolvedValue(undefined),
      forceFlush: jest.fn().mockResolvedValue(undefined),
    };
    const exporter = new RedactingSpanExporter(delegate as never);
    const span = { attributes: { 'url.full': 'https://x.example/a?token=t' } };
    const callback = jest.fn();

    exporter.export([span] as never, callback);

    expect(delegate.export).toHaveBeenCalledWith([span], callback);
    expect(span.attributes['url.full']).toBe('https://x.example/a?token=REDACTED');
  });

  it('delegates shutdown and forceFlush', async () => {
    const delegate = { export: jest.fn(), shutdown: jest.fn().mockResolvedValue(undefined) };
    const exporter = new RedactingSpanExporter(delegate as never);

    await exporter.forceFlush();
    await exporter.shutdown();

    expect(delegate.shutdown).toHaveBeenCalled();
  });
});

describe('isIgnoredIncomingRequestPath', () => {
  it('ignores exactly the health and metrics endpoints', () => {
    expect(isIgnoredIncomingRequestPath('/health', '/metrics')).toBe(true);
    expect(isIgnoredIncomingRequestPath('/api/health/', '/metrics')).toBe(true);
    expect(isIgnoredIncomingRequestPath('/api/health?probe=1', '/metrics')).toBe(true);
    expect(isIgnoredIncomingRequestPath('/metrics', '/metrics')).toBe(true);
  });

  it('does not ignore routes that merely contain or start with those paths', () => {
    expect(isIgnoredIncomingRequestPath('/api/clients/health-report', '/metrics')).toBe(false);
    expect(isIgnoredIncomingRequestPath('/api/agents/1/health', '/metrics')).toBe(false);
    expect(isIgnoredIncomingRequestPath('/metrics-export', '/metrics')).toBe(false);
    expect(isIgnoredIncomingRequestPath('/api/x?next=/health', '/metrics')).toBe(false);
  });
});

describe('normalizeRequestPathname', () => {
  it('drops query, fragment and trailing slashes', () => {
    expect(normalizeRequestPathname('/a/b/?x=1#f')).toBe('/a/b');
    expect(normalizeRequestPathname('/')).toBe('/');
    expect(normalizeRequestPathname(undefined)).toBe('/');
  });
});
