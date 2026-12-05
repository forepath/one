import { getCspNonce, setCspNonce } from './csp-nonce';
import { clearRuntimeConfigCspOrigins, setRuntimeConfigCspOrigins } from './csp-runtime-origins';
import {
  ANGULAR_CRITICAL_CSS_ONLOAD_HASH,
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  createSecurityHeadersMiddleware,
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  isCspEnforced,
  mergeCspThirdPartySources,
  parseCspConnectSrcExtra,
  parseCspExtraOrigins,
  resolveCspFrameAncestorsSources,
  type SecurityHeadersEnv,
  type SecurityHeadersOptions,
  WEB_ASSEMBLY_CSP_SOURCES,
} from './security-headers';

function runMiddleware(
  env: SecurityHeadersEnv,
  options?: SecurityHeadersOptions,
  res: object = {},
): { headers: Map<string, string>; res: object } {
  const headers = new Map<string, string>();
  const middleware = createSecurityHeadersMiddleware(env, options);
  const response = Object.assign(res, {
    setHeader(name: string, value: string) {
      headers.set(name, value);
    },
  });

  middleware({}, response, () => undefined);

  return { headers, res: response };
}

function directive(csp: string | undefined, name: string): string {
  const match = (csp ?? '').split('; ').find((entry) => entry.startsWith(`${name} `));

  return match ?? '';
}

describe('parseCspExtraOrigins', () => {
  it('returns [] for undefined or blank', () => {
    expect(parseCspExtraOrigins(undefined)).toEqual([]);
    expect(parseCspExtraOrigins('  ')).toEqual([]);
  });

  it('returns URL origins for valid http(s)/ws(s) tokens', () => {
    expect(parseCspExtraOrigins('https://example.com/foo, wss://socket.example.com , http://localhost:3000')).toEqual([
      'https://example.com',
      'wss://socket.example.com',
      'http://localhost:3000',
    ]);
  });

  it('ignores invalid URLs and non-http protocols', () => {
    expect(parseCspExtraOrigins('not-a-url ftp://example.com https://ok.example')).toEqual(['https://ok.example']);
  });

  it('drops hosts that could inject CSP syntax', () => {
    expect(parseCspExtraOrigins("https://a.example;script-src https://b.example'")).toEqual([]);
  });
});

describe('resolveCspFrameAncestorsSources', () => {
  it("defaults to 'none' when unset or blank", () => {
    expect(resolveCspFrameAncestorsSources(undefined)).toBe("'none'");
    expect(resolveCspFrameAncestorsSources('')).toBe("'none'");
    expect(resolveCspFrameAncestorsSources('  ')).toBe("'none'");
  });

  it('returns trimmed override and normalizes whitespace', () => {
    expect(resolveCspFrameAncestorsSources("'self'")).toBe("'self'");
    expect(resolveCspFrameAncestorsSources('  https://parent.example  ')).toBe('https://parent.example');
    expect(resolveCspFrameAncestorsSources("'self'   https://parent.example")).toBe("'self' https://parent.example");
  });

  it("falls back to 'none' if directive injection is attempted", () => {
    expect(resolveCspFrameAncestorsSources("'self'; script-src *")).toBe("'none'");
    expect(resolveCspFrameAncestorsSources('https://a.example\nhttps://b.example')).toBe("'none'");
  });
});

describe('parseCspConnectSrcExtra', () => {
  it('matches parseCspExtraOrigins', () => {
    expect(parseCspConnectSrcExtra('https://a.example https://b.example')).toEqual(
      parseCspExtraOrigins('https://a.example https://b.example'),
    );
  });
});

describe('isCspEnforced', () => {
  it('enforces by default and only falls back to report-only when explicitly disabled', () => {
    expect(isCspEnforced({})).toBe(true);
    expect(isCspEnforced({ CSP_ENFORCE: 'true' })).toBe(true);
    expect(isCspEnforced({ CSP_ENFORCE: '' })).toBe(true);
    expect(isCspEnforced({ CSP_ENFORCE: 'false' })).toBe(false);
    expect(isCspEnforced({ CSP_ENFORCE: ' OFF ' })).toBe(false);
    expect(isCspEnforced({ CSP_ENFORCE: '0' })).toBe(false);
  });
});

describe('mergeCspThirdPartySources', () => {
  it('unions every directive list without duplicates', () => {
    const merged = mergeCspThirdPartySources(
      GOOGLE_TAG_MANAGER_CSP_SOURCES,
      CLOUDFLARE_TURNSTILE_CSP_SOURCES,
      CLOUDFLARE_TURNSTILE_CSP_SOURCES,
      undefined,
    );

    expect(merged.scriptSrc).toEqual([
      'https://www.googletagmanager.com',
      'https://analytics.forepath.io',
      'https://challenges.cloudflare.com',
    ]);
    expect(merged.frameSrc).toEqual(['https://challenges.cloudflare.com']);
    expect(merged.styleSrc).toEqual([]);
  });
});

describe('createSecurityHeadersMiddleware', () => {
  afterEach(() => {
    clearRuntimeConfigCspOrigins();
  });

  it('enforces CSP by default', () => {
    const { headers } = runMiddleware({ NODE_ENV: 'production' });

    expect(headers.get('Content-Security-Policy')).toContain("default-src 'self'");
    expect(headers.get('Content-Security-Policy-Report-Only')).toBeUndefined();
  });

  it('falls back to report-only when CSP_ENFORCE=false', () => {
    const { headers } = runMiddleware({ NODE_ENV: 'production', CSP_ENFORCE: 'false' });

    expect(headers.get('Content-Security-Policy-Report-Only')).toContain("default-src 'self'");
    expect(headers.get('Content-Security-Policy')).toBeUndefined();
  });

  it("uses a per-response nonce instead of 'unsafe-inline' / 'unsafe-eval' in script-src", () => {
    const first = runMiddleware({ NODE_ENV: 'production' });
    const second = runMiddleware({ NODE_ENV: 'production' });
    const firstNonce = getCspNonce(first.res);
    const secondNonce = getCspNonce(second.res);
    const scriptSrc = directive(first.headers.get('Content-Security-Policy'), 'script-src');

    expect(firstNonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(secondNonce).toBeDefined();
    expect(secondNonce).not.toBe(firstNonce);
    expect(scriptSrc).toContain(`'nonce-${firstNonce}'`);
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).toContain(`'unsafe-hashes' ${ANGULAR_CRITICAL_CSS_ONLOAD_HASH}`);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
  });

  it('reuses a nonce already assigned to the response (delegating front + locale SSR app)', () => {
    const res = {};

    setCspNonce(res, 'outer-nonce');

    const { headers } = runMiddleware({ NODE_ENV: 'production' }, undefined, res);

    expect(getCspNonce(res)).toBe('outer-nonce');
    expect(headers.get('Content-Security-Policy')).toContain("'nonce-outer-nonce'");
  });

  it("adds 'unsafe-eval' only when CSP_ALLOW_UNSAFE_EVAL=true", () => {
    const { headers } = runMiddleware({ NODE_ENV: 'production', CSP_ALLOW_UNSAFE_EVAL: 'true' });

    expect(directive(headers.get('Content-Security-Policy'), 'script-src')).toContain("'unsafe-eval'");
  });

  it("keeps 'unsafe-inline' for styles without a nonce (a nonce would disable it)", () => {
    const { headers } = runMiddleware({ NODE_ENV: 'production' });
    const styleSrc = directive(headers.get('Content-Security-Policy'), 'style-src');

    expect(styleSrc).toBe("style-src 'self' 'unsafe-inline'");
  });

  it('limits connect-src to self, runtime CONFIG origins (with WebSocket counterparts) and extras', () => {
    setRuntimeConfigCspOrigins({
      console: {
        urls: {
          restApi: 'https://api.example.com/api',
          websocket: { default: 'https://api.example.com/socket/clients', vnc: 'wss://vnc.example.com/socket/vnc' },
        },
      },
      authentication: { config: { type: 'oidc', issuer: 'https://id.example.com/realms/main' } },
      application: { productName: 'Agenstra', production: true },
    });

    const { headers } = runMiddleware({
      NODE_ENV: 'production',
      CSP_CONNECT_SRC_EXTRA: 'http://host.docker.internal:3100',
    });
    const connectSrc = directive(headers.get('Content-Security-Policy'), 'connect-src');

    expect(connectSrc).toBe(
      "connect-src 'self' https://api.example.com wss://api.example.com wss://vnc.example.com " +
        'https://vnc.example.com https://id.example.com wss://id.example.com ' +
        'http://host.docker.internal:3100 ws://host.docker.internal:3100',
    );
    expect(connectSrc).not.toMatch(/ https: | wss:( |$)/);
  });

  it('reads the runtime CONFIG origins on every request', () => {
    const middleware = createSecurityHeadersMiddleware({ NODE_ENV: 'production' });
    const headers = new Map<string, string>();
    const res = {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
    };

    middleware({}, res, () => undefined);
    expect(directive(headers.get('Content-Security-Policy'), 'connect-src')).toBe("connect-src 'self'");

    setRuntimeConfigCspOrigins({ api: 'https://later.example.com/api' });
    middleware({}, { ...res }, () => undefined);

    expect(directive(headers.get('Content-Security-Policy'), 'connect-src')).toContain('https://later.example.com');
  });

  it('accepts a custom runtime origin resolver', () => {
    const { headers } = runMiddleware(
      { NODE_ENV: 'production' },
      { getRuntimeConnectSrcOrigins: () => ['https://custom.example.com/path', 'javascript:alert(1)'] },
    );
    const connectSrc = directive(headers.get('Content-Security-Policy'), 'connect-src');

    expect(connectSrc).toBe("connect-src 'self' https://custom.example.com wss://custom.example.com");
  });

  it('keeps scheme-wide connect sources in development', () => {
    const { headers } = runMiddleware({ NODE_ENV: 'development', CSP_CONNECT_SRC_EXTRA: 'https://example.com' });
    const connectSrc = directive(headers.get('Content-Security-Policy'), 'connect-src');

    expect(connectSrc).toContain('http:');
    expect(connectSrc).toContain('ws:');
    expect(connectSrc).toContain('https://example.com');
  });

  it('adds third-party sources to their directives and script hosts to connect-src', () => {
    const { headers } = runMiddleware(
      { NODE_ENV: 'production' },
      {
        thirdPartySources: mergeCspThirdPartySources(GOOGLE_TAG_MANAGER_CSP_SOURCES, CLOUDFLARE_TURNSTILE_CSP_SOURCES),
      },
    );
    const csp = headers.get('Content-Security-Policy');

    expect(directive(csp, 'script-src')).toContain('https://www.googletagmanager.com');
    expect(directive(csp, 'script-src')).toContain('https://challenges.cloudflare.com');
    expect(directive(csp, 'frame-src')).toBe("frame-src 'self' blob: https://challenges.cloudflare.com");
    expect(directive(csp, 'img-src')).toContain('https://www.googletagmanager.com');
    expect(directive(csp, 'connect-src')).toContain('https://analytics.forepath.io');
    expect(directive(csp, 'connect-src')).toContain('https://challenges.cloudflare.com');
  });

  it("allows 'wasm-unsafe-eval' only through the WebAssembly preset and keeps it out of connect-src", () => {
    const { headers } = runMiddleware(
      { NODE_ENV: 'production' },
      { thirdPartySources: { scriptSrc: [...(WEB_ASSEMBLY_CSP_SOURCES.scriptSrc ?? []), "'unsafe-inline'"] } },
    );
    const csp = headers.get('Content-Security-Policy');

    expect(directive(csp, 'script-src')).toContain("'wasm-unsafe-eval'");
    expect(directive(csp, 'script-src')).not.toContain("'unsafe-inline'");
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self'");
  });

  it('mirrors CSP_SCRIPT_SRC_EXTRA hosts into connect-src', () => {
    const { headers } = runMiddleware({
      NODE_ENV: 'production',
      CSP_SCRIPT_SRC_EXTRA: 'https://www.googletagmanager.com/gtm.js https://analytics.forepath.io',
    });
    const csp = headers.get('Content-Security-Policy');

    expect(directive(csp, 'script-src')).toMatch(/https:\/\/www\.googletagmanager\.com/);
    expect(directive(csp, 'connect-src')).toContain('https://analytics.forepath.io');
  });

  it('sets object-src none and a default frame-src', () => {
    const { headers } = runMiddleware({ NODE_ENV: 'production' });
    const csp = headers.get('Content-Security-Policy');

    expect(csp).toContain("object-src 'none'");
    expect(directive(csp, 'frame-src')).toBe("frame-src 'self' blob:");
    expect(directive(csp, 'worker-src')).toBe("worker-src 'self' blob:");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('overrides frame-ancestors when CSP_FRAME_ANCESTORS is set', () => {
    const { headers } = runMiddleware({ NODE_ENV: 'development', CSP_FRAME_ANCESTORS: 'https://embedder.example' });

    expect(headers.get('Content-Security-Policy')).toContain('frame-ancestors https://embedder.example');
    expect(headers.get('X-Frame-Options')).toBeUndefined();
  });

  it("sets X-Frame-Options to DENY by default and SAMEORIGIN when frame-ancestors is only 'self'", () => {
    expect(runMiddleware({ NODE_ENV: 'development' }).headers.get('X-Frame-Options')).toBe('DENY');
    expect(
      runMiddleware({ NODE_ENV: 'development', CSP_FRAME_ANCESTORS: "'self'" }).headers.get('X-Frame-Options'),
    ).toBe('SAMEORIGIN');
  });

  it('appends extra origins to worker-src, style-src, img-src, font-src, frame-src, default-src and base-uri', () => {
    const { headers } = runMiddleware({
      NODE_ENV: 'development',
      CSP_WORKER_SRC_EXTRA: 'https://worker.example.com/path',
      CSP_STYLE_SRC_EXTRA: 'https://fonts.googleapis.com',
      CSP_IMG_SRC_EXTRA: 'https://www.google-analytics.com',
      CSP_FONT_SRC_EXTRA: 'https://fonts.gstatic.com',
      CSP_FRAME_SRC_EXTRA: 'https://frames.example.com',
      CSP_DEFAULT_SRC_EXTRA: 'https://cdn.example.com/assets',
      CSP_BASE_URI_EXTRA: 'https://allowed-base.example/path',
    });
    const csp = headers.get('Content-Security-Policy') ?? '';

    expect(csp).toMatch(/worker-src[^;]*https:\/\/worker\.example\.com/);
    expect(csp).toMatch(/style-src[^;]*https:\/\/fonts\.googleapis\.com/);
    expect(csp).toMatch(/img-src[^;]*https:\/\/www\.google-analytics\.com/);
    expect(csp).toMatch(/font-src[^;]*https:\/\/fonts\.gstatic\.com/);
    expect(csp).toMatch(/frame-src[^;]*https:\/\/frames\.example\.com/);
    expect(csp).toMatch(/default-src[^;]*'self'[^;]*https:\/\/cdn\.example\.com/);
    expect(csp).toMatch(/base-uri[^;]*'self'[^;]*https:\/\/allowed-base\.example/);
  });

  it('adds production-only headers when NODE_ENV=production', () => {
    const { headers } = runMiddleware({ NODE_ENV: 'production' });

    expect(headers.get('Strict-Transport-Security')).toBe('max-age=15552000; includeSubDomains');
    expect(headers.get('Cross-Origin-Resource-Policy')).toBe('same-site');
  });
});
