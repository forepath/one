import { applyCspNonceToHtml, generateCspNonce, getCspNonce, isHtmlContentType, setCspNonce } from './csp-nonce';

describe('csp-nonce', () => {
  describe('generateCspNonce', () => {
    it('returns a fresh 128-bit base64 value per call', () => {
      const first = generateCspNonce();
      const second = generateCspNonce();

      expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(second).not.toBe(first);
    });
  });

  describe('setCspNonce / getCspNonce', () => {
    it('stores the nonce on the response object (shared across bundles via a global symbol)', () => {
      const res = {};

      expect(getCspNonce(res)).toBeUndefined();
      setCspNonce(res, 'n1');
      expect(getCspNonce(res)).toBe('n1');
      expect(Object.keys(res)).toEqual([]);
      expect((res as Record<symbol, unknown>)[Symbol.for('forepath.frontend.cspNonce')]).toBe('n1');
      setCspNonce(res, 'n2');
      expect(getCspNonce(res)).toBe('n2');
    });

    it('returns undefined for missing responses', () => {
      expect(getCspNonce(undefined)).toBeUndefined();
      expect(getCspNonce(null)).toBeUndefined();
    });
  });

  describe('applyCspNonceToHtml', () => {
    const html = [
      '<!doctype html><html><head>',
      '<script>document.documentElement.dataset.x = "1";</script>',
      '<script type="importmap">{"imports":{}}</script>',
      '<script type="application/json" id="runtime-config">{}</script>',
      '<script src="main.js" type="module"></script>',
      '</head><body><app-root ng-version="21"></app-root></body></html>',
    ].join('');

    it('adds the nonce to every script tag and ngCspNonce to the app root', () => {
      const result = applyCspNonceToHtml(html, 'abc');

      expect(result).toContain('<script nonce="abc">document.documentElement');
      expect(result).toContain('<script nonce="abc" type="importmap">');
      expect(result).toContain('<script nonce="abc" type="application/json" id="runtime-config">');
      expect(result).toContain('<script nonce="abc" src="main.js" type="module">');
      expect(result).toContain('<app-root ngCspNonce="abc" ng-version="21">');
      expect(result.match(/ nonce="abc"/g)).toHaveLength(4);
    });

    it('keeps scripts that already carry a nonce and replaces an existing ngCspNonce value', () => {
      const result = applyCspNonceToHtml(
        '<script nonce="keep">a()</script><app-root ngcspnonce="placeholder"></app-root>',
        'fresh',
      );

      expect(result).toContain('<script nonce="keep">');
      expect(result).toContain('<app-root ngcspnonce="fresh">');
      expect(result).not.toContain('placeholder');
    });

    it('does not touch look-alike tags or other elements', () => {
      const source = '<scripts></scripts><app-root-shell></app-root-shell><app-root></app-root>';
      const result = applyCspNonceToHtml(source, 'n');

      expect(result).toBe('<scripts></scripts><app-root-shell></app-root-shell><app-root ngCspNonce="n"></app-root>');
    });

    it('supports a custom root element', () => {
      expect(applyCspNonceToHtml('<body><docs-root></docs-root></body>', 'n', 'docs-root')).toBe(
        '<body><docs-root ngCspNonce="n"></docs-root></body>',
      );
    });
  });

  describe('isHtmlContentType', () => {
    it('detects HTML content types only', () => {
      expect(isHtmlContentType('text/html; charset=utf-8')).toBe(true);
      expect(isHtmlContentType('application/javascript')).toBe(false);
      expect(isHtmlContentType(undefined)).toBe(false);
    });
  });
});
