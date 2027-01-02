import type { ContributorPackage } from './contributor-packages';
import { runRemovedContributorsCommand } from './removed-contributors.command';

describe('runRemovedContributorsCommand', () => {
  const acme = {
    key: 'acme',
    migrations: ['plugin__addon__acme__A'],
    tables: [{ name: 'app_acme_hosts', rows: 5 }],
    types: [],
    rows: [],
  };
  const start = async (args: string[], packages: Partial<ContributorPackage>[] = [], data = [acme]) => {
    const store = { list: jest.fn(async () => data), delete: jest.fn(async () => undefined) };
    const lines: string[] = [];
    const exitCode = await runRemovedContributorsCommand({
      args,
      store,
      packages: packages as ContributorPackage[],
      print: (line) => lines.push(line),
    });

    return { exitCode, output: lines.join('\n'), deleted: store.delete.mock.calls.flat() };
  };

  it('only shows the data until it is asked to delete', async () => {
    const { exitCode, output, deleted } = await start([]);

    expect(exitCode).toBe(0);
    expect(output).toContain('table app_acme_hosts (5 rows)');
    expect(output).toContain('Nothing was deleted');
    expect(deleted).toEqual([]);
    expect((await start([], [], [])).output).toBe('There is no data of removed contributors.');
  });

  it('deletes the data of one contributor', async () => {
    expect(await start(['acme', '--delete'])).toMatchObject({ exitCode: 0, deleted: [acme] });
  });

  it('never deletes without the key of a removed contributor', async () => {
    for (const args of [['--delete'], ['antivirus', '--delete'], ['acme', 'other', '--delete']]) {
      expect(await start(args)).toMatchObject({ exitCode: 1, deleted: [] });
    }
  });

  it('warns when an installed package could be the owner', async () => {
    const { output } = await start([], [{ entry: 'acme-old' }, { entry: 'known', key: 'known' }]);

    expect(output).toContain('do not say which contributor they bring: acme-old.');
  });
});
