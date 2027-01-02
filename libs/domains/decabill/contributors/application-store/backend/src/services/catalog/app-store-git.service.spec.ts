import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { AppStoreGitService } from './app-store-git.service';

jest.mock('node:child_process', () => ({ execFile: jest.fn() }));
jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));

const COMMIT = 'a'.repeat(40);
const URL = 'https://git.example.com/team/apps.git';

type Answer = (error: Error | null, stdout: string, stderr: string) => void;

describe('AppStoreGitService', () => {
  const run = execFile as unknown as jest.Mock;
  const calls = () => run.mock.calls.map(([, args]) => args as string[]);
  const git = new AppStoreGitService();

  beforeEach(() => {
    jest.clearAllMocks();
    (lookup as jest.Mock).mockResolvedValue([{ address: '203.0.113.5' }]);
    run.mockImplementation((_file: string, args: string[], _options: object, answer: Answer) => {
      if (args.includes('rev-parse')) return answer(null, `${COMMIT}\n`, '');

      const checkout = args.at(-1) as string;

      mkdirSync(join(checkout, 'apps'), { recursive: true });
      mkdirSync(join(checkout, '.git'));
      writeFileSync(join(checkout, '.git', 'config'), 'x');
      writeFileSync(join(checkout, 'apps', 'index.yaml'), 'apps: []');
      symlinkSync('/etc/hostname', join(checkout, 'link'));

      return answer(null, '', '');
    });
  });

  it('reads the files of a branch, never links or the data of git', async () => {
    await expect(git.fetch(URL, 'main')).resolves.toEqual({
      files: new Map([['apps/index.yaml', Buffer.from('apps: []')]]),
      commit: COMMIT,
      transport: 'https',
    });
  });

  it('allows one transport only and connects to the address that was checked', async () => {
    await git.fetch(URL, 'main');

    const args = calls()[0] as string[];

    expect(args).toEqual(
      expect.arrayContaining([
        'protocol.allow=never',
        'protocol.https.allow=always',
        'core.hooksPath=/dev/null',
        'http.followRedirects=false',
        'http.curloptResolve=git.example.com:443:203.0.113.5',
        'submodule.recurse=false',
        '--depth=1',
      ]),
    );
    expect(args.indexOf('--')).toBeGreaterThan(args.indexOf('--branch=main'));
  });

  it('refuses addresses that are not public, and URLs and names that are not valid', async () => {
    (lookup as jest.Mock).mockResolvedValue([{ address: '203.0.113.5' }, { address: '10.0.0.1' }]);

    await expect(git.fetch(URL, 'main')).rejects.toThrow('private or loopback address');
    await expect(git.fetch('file:///etc', 'main')).rejects.toThrow('not supported');
    await expect(git.fetch(URL, '--upload-pack=x')).rejects.toThrow('not valid');
    expect(run).not.toHaveBeenCalled();
  });

  it('clones completely when the server has no shallow clones', async () => {
    run.mockImplementationOnce((_file: string, _args: string[], _options: object, answer: Answer) =>
      answer(new Error('x'), '', 'dumb http transport does not support shallow capabilities'),
    );

    await git.fetch(URL, 'main');

    expect(calls()[1]).not.toContain('--depth=1');
  });

  it('never shows temporary folders in errors', async () => {
    run.mockImplementation((_file: string, _args: string[], _options: object, answer: Answer) =>
      answer(new Error('x'), '', `Cloning into 'x'...\nfatal: could not write /tmp/decabill-app-store-Ab1/repo`),
    );

    await expect(git.fetch(URL, 'main')).rejects.toThrow('https: fatal: could not write <tmp>');
  });
});
