import {
  isPdfRendererRequestAllowed,
  resolvePdfRendererAllowedHosts,
  resolvePdfRendererLaunchArgs,
} from './html-pdf-policy.utils';

describe('PDF renderer network and sandbox policy', () => {
  const before = { ...process.env };
  const allowed = resolvePdfRendererAllowedHosts();

  afterEach(() => {
    process.env = { ...before };
  });

  it('allows data URLs and HTTPS to the font hosts only', () => {
    expect(isPdfRendererRequestAllowed('data:image/png;base64,AAAA', allowed)).toBe(true);
    expect(isPdfRendererRequestAllowed('https://fonts.googleapis.com/css2?family=X', allowed)).toBe(true);
    expect(isPdfRendererRequestAllowed('http://fonts.googleapis.com/css2', allowed)).toBe(false);
    expect(isPdfRendererRequestAllowed('https://fonts.gstatic.com:8443/x', allowed)).toBe(false);
    expect(isPdfRendererRequestAllowed('https://evil.example/x.png', allowed)).toBe(false);
    expect(isPdfRendererRequestAllowed('file:///etc/passwd', allowed)).toBe(false);
    expect(isPdfRendererRequestAllowed('http://localhost:3000/api', allowed)).toBe(false);
  });

  it('blocks all network with an empty host list', () => {
    process.env['PDF_RENDERER_ALLOWED_HOSTS'] = '';

    const none = resolvePdfRendererAllowedHosts();

    expect(none.size).toBe(0);
    expect(isPdfRendererRequestAllowed('https://fonts.gstatic.com/s/font.woff2', none)).toBe(false);
  });

  it('keeps --no-sandbox unless PDF_RENDERER_NO_SANDBOX=false', () => {
    expect(resolvePdfRendererLaunchArgs()).toContain('--no-sandbox');
    process.env['PDF_RENDERER_NO_SANDBOX'] = 'false';
    expect(resolvePdfRendererLaunchArgs()).toEqual(['--disable-dev-shm-usage']);
  });
});
