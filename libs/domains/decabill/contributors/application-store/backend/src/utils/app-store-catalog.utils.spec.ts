import { isSafeSvg, latestInstallable, notInstallableText } from './app-store-catalog.utils';

const version = (name: string, channel = 'stable', installable = true) => ({ version: name, channel, installable });

describe('latestInstallable', () => {
  it('prefers the newest stable version', () => {
    expect(latestInstallable([version('1.9.0'), version('1.10.0'), version('2.0.0-beta.1', 'beta')])).toBe('1.10.0');
  });

  it('falls back to other channels, never to what cannot be installed', () => {
    expect(latestInstallable([version('1.0.0', 'stable', false), version('0.9.0', 'beta')])).toBe('0.9.0');
    expect(latestInstallable([version('1.0.0', 'stable', false)])).toBeNull();
  });
});

describe('notInstallableText', () => {
  const issue = (message: string, service?: string) => ({ severity: 'error', message, service }) as never;

  it('names the first problems once', () => {
    const lint = [issue('a', 'web'), issue('a', 'web'), issue('b'), issue('c'), issue('d')];

    expect(notInstallableText({ version: '1.0.0', lint })).toBe(
      'Version 1.0.0 did not pass the policy check and cannot be installed. service web: a; b; c; and 1 more. Correct the template in its repository',
    );
  });

  it('says nothing more without problems', () => {
    expect(notInstallableText({ version: '1.0.0', lint: null })).toBe(
      'Version 1.0.0 did not pass the policy check and cannot be installed',
    );
  });
});

describe('isSafeSvg', () => {
  it('accepts pictures only', () => {
    expect(isSafeSvg('<svg><path d="M0 0"/></svg>')).toBe(true);
    expect(isSafeSvg('<html></html>')).toBe(false);
  });

  it.each(['<script>1</script>', '<g onload="x"/>', '<foreignObject/>', '<use xlink:href="https://a.de"/>'])(
    'refuses %s',
    (content) => {
      expect(isSafeSvg(`<svg>${content}</svg>`)).toBe(false);
    },
  );
});
