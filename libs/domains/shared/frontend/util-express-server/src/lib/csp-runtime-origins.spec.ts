import {
  clearRuntimeConfigCspOrigins,
  collectCspOriginsFromConfig,
  getRuntimeConfigCspOrigins,
  setRuntimeConfigCspOrigins,
  toCspSafeOrigin,
  withWebSocketCounterparts,
} from './csp-runtime-origins';

describe('csp-runtime-origins', () => {
  afterEach(() => {
    clearRuntimeConfigCspOrigins();
  });

  describe('toCspSafeOrigin', () => {
    it('normalizes http(s) / ws(s) URLs to their origin', () => {
      expect(toCspSafeOrigin('https://api.example.com/api?x=1')).toBe('https://api.example.com');
      expect(toCspSafeOrigin(' wss://socket.example.com:8443/path ')).toBe('wss://socket.example.com:8443');
      expect(toCspSafeOrigin('http://[::1]:3000/')).toBe('http://[::1]:3000');
      expect(toCspSafeOrigin('http://my_service:3100')).toBe('http://my_service:3100');
    });

    it('rejects other schemes, invalid URLs and hosts with CSP syntax', () => {
      expect(toCspSafeOrigin('javascript:alert(1)')).toBeNull();
      expect(toCspSafeOrigin('data:text/html,x')).toBeNull();
      expect(toCspSafeOrigin('not a url')).toBeNull();
      expect(toCspSafeOrigin('https://a.example;script-src')).toBeNull();
      expect(toCspSafeOrigin("https://a.example'")).toBeNull();
    });
  });

  describe('withWebSocketCounterparts', () => {
    it('adds the ws(s) / http(s) twin of every origin without duplicates', () => {
      expect(
        withWebSocketCounterparts(['https://a.example', 'http://b.example:3100', 'wss://c.example', 'wss://a.example']),
      ).toEqual([
        'https://a.example',
        'wss://a.example',
        'http://b.example:3100',
        'ws://b.example:3100',
        'wss://c.example',
        'https://c.example',
      ]);
    });
  });

  describe('collectCspOriginsFromConfig', () => {
    it('collects origins of URL-valued strings in nested objects and arrays', () => {
      expect(
        collectCspOriginsFromConfig({
          api: { urls: { restApi: 'https://api.example.com/api', websocket: 'https://api.example.com/socket' } },
          authentication: { config: { issuer: 'https://id.example.com/realms/x', clientId: 'console' } },
          list: ['wss://events.example.com/ws', 42, null, { nested: 'http://docs.example.com/x' }],
          label: 'https is great',
          relative: '/api',
        }),
      ).toEqual([
        'https://api.example.com',
        'https://id.example.com',
        'wss://events.example.com',
        'http://docs.example.com',
      ]);
    });

    it('returns [] for empty or non-object values', () => {
      expect(collectCspOriginsFromConfig({})).toEqual([]);
      expect(collectCspOriginsFromConfig(undefined)).toEqual([]);
      expect(collectCspOriginsFromConfig('https://top.example')).toEqual(['https://top.example']);
    });
  });

  describe('setRuntimeConfigCspOrigins', () => {
    it('stores the origins with WebSocket counterparts and clears them for an empty CONFIG', () => {
      setRuntimeConfigCspOrigins({ api: 'https://api.example.com/api' });

      expect(getRuntimeConfigCspOrigins()).toEqual(['https://api.example.com', 'wss://api.example.com']);

      setRuntimeConfigCspOrigins({});

      expect(getRuntimeConfigCspOrigins()).toEqual([]);
    });
  });
});
