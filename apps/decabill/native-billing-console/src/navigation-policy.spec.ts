import { TRUSTED_NAVIGATION_ORIGINS } from './brand';
import { appOrigin } from './ipc-sender';
import { connectSrcOrigins, ConsoleNavigationGuard, parseOriginList, runtimeConfigOrigins } from './navigation-policy';

const origin = appOrigin(4321);
const api = 'https://api.example.com';
const issuer = 'https://login.example.com';

function guard(trusted: string[] = [api, issuer]): ConsoleNavigationGuard {
  return new ConsoleNavigationGuard(origin, trusted);
}

describe('runtimeConfigOrigins', () => {
  it('collects the servers of every section and the OIDC issuer', () => {
    const config = {
      console: {
        urls: {
          restApi: 'https://api.example.com/api',
          websocket: { default: 'https://api.example.com/socket/clients', vnc: 'wss://vnc.example.com/socket/vnc' },
        },
      },
      billing: { urls: { restApi: 'http://billing.internal:3200/api', frontend: 'https://portal.example.com' } },
      authentication: {
        config: {
          type: 'oidc',
          issuer: 'https://login.example.com/realms/main',
          postLogoutRedirectUri: 'javascript:x',
        },
      },
    };

    expect(runtimeConfigOrigins(config).sort()).toEqual(
      [
        'http://billing.internal:3200',
        'https://api.example.com',
        'https://login.example.com',
        'https://portal.example.com',
        'wss://vnc.example.com',
      ].sort(),
    );
  });

  it('leaves out links for people and anything that is not a server URL', () => {
    const config = {
      cookieConsent: { urls: { privacyPolicy: 'https://legal.example.com/privacy' } },
      socialPreview: { urls: { image: 'https://cdn.example.com/og.png' } },
      console: { urls: { restApi: 'file:///etc/passwd', websocket: 42 } },
    };

    expect(runtimeConfigOrigins(config)).toEqual([]);
    expect(runtimeConfigOrigins(null)).toEqual([]);
    expect(runtimeConfigOrigins('https://api.example.com')).toEqual([]);
  });
});

describe('parseOriginList', () => {
  it('accepts http(s) origins from arrays and separated strings', () => {
    expect(parseOriginList(['https://idp.example.com/path?x=1', 'http://sso.local:8080', 42])).toEqual([
      'https://idp.example.com',
      'http://sso.local:8080',
    ]);
    expect(parseOriginList('https://a.example.com, https://b.example.com https://a.example.com')).toEqual([
      'https://a.example.com',
      'https://b.example.com',
    ]);
  });

  it('drops other schemes and invalid entries', () => {
    expect(parseOriginList('wss://ws.example.com file:///tmp javascript:alert(1) not-a-url')).toEqual([]);
    expect(parseOriginList(undefined)).toEqual([]);
    expect(parseOriginList({ origin: 'https://a.example.com' })).toEqual([]);
  });
});

describe('connectSrcOrigins', () => {
  it('adds the websocket origin of each http(s) server', () => {
    expect(connectSrcOrigins(['http://api.internal:3100', 'https://api.example.com', 'wss://vnc.example.com'])).toEqual(
      [
        'http://api.internal:3100',
        'ws://api.internal:3100',
        'https://api.example.com',
        'wss://api.example.com',
        'wss://vnc.example.com',
      ],
    );
  });
});

describe('ConsoleNavigationGuard', () => {
  it('keeps the app origin and the trusted origins in the window', () => {
    const navigation = guard();

    expect(navigation.navigate(`${origin}/en/invoices`)).toBe('allow');
    expect(navigation.navigate('https://api.example.com/api/auth/saml/login')).toBe('allow');
    expect(navigation.navigate('https://login.example.com/authorize?client_id=x')).toBe('allow');
  });

  it('opens other web links in the system browser and blocks other schemes', () => {
    const navigation = guard();

    expect(navigation.navigate('https://evil.example.net/')).toBe('external');
    expect(navigation.navigate('http://localhost:4321/')).toBe('external');
    expect(navigation.navigate('mailto:team@example.com')).toBe('external');
    expect(navigation.navigate('file:///etc/passwd')).toBe('block');
    expect(navigation.navigate('javascript:alert(1)')).toBe('block');
    expect(navigation.navigate('not a url')).toBe('block');
  });

  it('ignores trusted entries that are not http(s) origins', () => {
    const navigation = guard(['wss://api.example.com']);

    expect(navigation.navigate('https://api.example.com/')).toBe('external');
  });

  it('follows a redirect of a trusted server to an identity provider for the rest of the flow', () => {
    const navigation = guard();

    navigation.started('https://api.example.com/api/auth/saml/login');
    expect(navigation.redirect('https://idp.corp.example/sso/saml?SAMLRequest=x')).toBe('allow');
    // The identity provider's own pages and its own redirects stay in the window during the flow.
    expect(navigation.navigate('https://idp.corp.example/sso/mfa')).toBe('allow');
    expect(navigation.redirect('https://federation.example/login')).toBe('allow');
    // Back on the app origin the flow ends.
    navigation.committed(`${origin}/en/auth/callback`);
    expect(navigation.navigate('https://idp.corp.example/sso/mfa')).toBe('external');
  });

  it('never lets the app origin or an untrusted page redirect out of the allowlist', () => {
    const navigation = guard();

    navigation.started(`${origin}/en/`);
    expect(navigation.redirect('https://evil.example.net/')).toBe('external');
    expect(navigation.redirect('https://api.example.com/api/health', `${origin}/`)).toBe('allow');
    expect(navigation.redirect('https://other.example.net/', 'https://untrusted.example/')).toBe('external');
  });

  it('requires https for flow redirects and blocks non-web redirect targets', () => {
    const navigation = guard();

    navigation.started('https://api.example.com/api/auth/saml/login');
    expect(navigation.redirect('http://idp.corp.example/sso')).toBe('external');
    expect(navigation.redirect('file:///etc/passwd')).toBe('block');
    expect(navigation.redirect('mailto:team@example.com')).toBe('block');
  });

  it('keeps the built-in Stripe Checkout and its 3-D Secure redirects in the window', () => {
    const navigation = guard([...TRUSTED_NAVIGATION_ORIGINS, api]);

    expect(navigation.navigate('https://checkout.stripe.com/c/pay/cs_test_123')).toBe('allow');
    navigation.started('https://checkout.stripe.com/c/pay/cs_test_123');
    expect(navigation.redirect('https://hooks.stripe.com/3d_secure_2/authenticate')).toBe('allow');
  });
});
