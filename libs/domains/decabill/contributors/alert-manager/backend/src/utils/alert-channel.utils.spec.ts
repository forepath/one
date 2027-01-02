import {
  channelAddressLabel,
  createSigningSecret,
  normalizeChannelEmail,
  normalizeChannelTarget,
  normalizeChannelUrl,
} from './alert-channel.utils';

describe('channel addresses', () => {
  it('checks emails and URLs', () => {
    expect(normalizeChannelEmail(' Ops@Example.com ')).toBe('ops@example.com');
    expect(normalizeChannelEmail('ops@Exam\u00adple.com.')).toBe('ops@example.com');
    expect(normalizeChannelEmail('ops@bücher.example')).toBe('ops@xn--bcher-kva.example');
    expect(normalizeChannelUrl('https://example.com/a?b=c')).toBe('https://example.com/a?b=c');

    for (const email of [
      '',
      'a',
      'a@b',
      'a@b.c,d@e.f',
      'a@b.c\nBcc: x@y.z',
      'a@.',
      'a@exa mple.com',
      'a@b.c@d.e',
      undefined,
    ]) {
      expect(() => normalizeChannelEmail(email)).toThrow();
    }

    for (const url of ['', 'http://example.com', 'https://u:p@example.com', 'ftp://example.com', 'example.com']) {
      expect(() => normalizeChannelUrl(url)).toThrow();
    }
  });

  it('keeps the stored address and secret when nothing new is given', () => {
    const stored = { url: 'https://example.com/a', signingSecret: 'whsec_x' };

    expect(normalizeChannelTarget('webhook', {}, stored)).toEqual(stored);
    expect(normalizeChannelTarget('webhook', { url: 'https://example.com/b' }, stored).signingSecret).toBe('whsec_x');
    expect(normalizeChannelTarget('slack', { url: 'https://hooks.slack.com/x' })).toEqual({
      url: 'https://hooks.slack.com/x',
    });
    expect(createSigningSecret()).not.toBe(createSigningSecret());
  });

  it('shows only the host of a URL', () => {
    const label = channelAddressLabel('slack', { url: 'https://hooks.slack.com/services/T0/B0/token?x=1' }, null);

    expect(label).toBe('https://hooks.slack.com/…');
    expect(channelAddressLabel('login_email', {}, 'me@example.com')).toBe('me@example.com');
    expect(channelAddressLabel('email', { email: 'a@b.c' }, null)).toBe('a@b.c');
  });
});
