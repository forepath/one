import type { RegistrationSet } from '@forepath/shared/backend/util-contributors';
import { DataSource, type DataSourceOptions } from 'typeorm';

import { DELETE_OPTION, REMOVED_CONTRIBUTORS_COMMAND } from './constants/removed-contributors.constants';
import type { ContributorPackages } from './contributor-packages';
import {
  type RemovedContributorData,
  RemovedContributorDataStore,
  type RemovedContributorOptions,
} from './removed-contributor-data';

export interface RemovedContributorsCommandOptions {
  /** What the operator has written after the name of the command. */
  args: readonly string[];
  store: Pick<RemovedContributorDataStore, 'list' | 'delete'>;
  /** What the configuration lists. Packages from before the check do not always say which contributor they bring. */
  packages: ContributorPackages['packages'];
  print: (line: string) => void;
}

function describe({ key, migrations, tables, types, rows }: RemovedContributorData): string[] {
  return [
    `${key}:`,
    ...tables.map(({ name, rows: count }) => `  table ${name} (${count} rows)`),
    ...types.map((name) => `  type ${name}`),
    ...rows.map(({ table, count }) => `  ${count} rows in ${table}`),
    `  ${migrations.length} entries in migrations`,
  ];
}

/**
 * Shows the data of contributors that were removed, and deletes that of one contributor when asked to. Returns the exit
 * code.
 */
export async function runRemovedContributorsCommand(options: RemovedContributorsCommandOptions): Promise<number> {
  const { args, store, packages, print } = options;
  const keys = args.filter((arg) => arg !== DELETE_OPTION);
  const shouldDelete = args.includes(DELETE_OPTION);
  const [key] = keys;

  if (keys.length > 1 || (shouldDelete && !key)) {
    print(`Usage: ${REMOVED_CONTRIBUTORS_COMMAND} [key] [${DELETE_OPTION}]`);

    return 1;
  }

  const found = (await store.list()).filter((data) => !key || data.key === key);

  if (found.length === 0) {
    print(key ? `There is no data of a removed contributor "${key}".` : 'There is no data of removed contributors.');

    return key ? 1 : 0;
  }

  found.flatMap(describe).forEach(print);

  const unknown = packages.filter((entry) => !entry.key).map(({ entry }) => entry);

  if (unknown.length > 0) {
    print(`These installed packages do not say which contributor they bring: ${unknown.join(', ')}.`);
    print('Make sure that the data above is not theirs.');
  }

  if (!shouldDelete) {
    print(`Nothing was deleted. Make a backup, then add the key and ${DELETE_OPTION} to delete this data for good.`);

    return 0;
  }

  for (const data of found) await store.delete(data);

  print(`The data of "${key}" was deleted.`);

  return 0;
}

export interface StartRemovedContributorsCommandOptions
  extends Pick<RemovedContributorOptions, 'application' | 'rows'> {
  args: readonly string[];
  /** Connection to the database of the application, with the tables of the application itself. */
  dataSourceOptions: DataSourceOptions;
  registrations: RegistrationSet;
  packages: ContributorPackages['packages'];
}

/** Runs the command with the database of the application and ends. */
export async function startRemovedContributorsCommand(options: StartRemovedContributorsCommandOptions): Promise<void> {
  const { args, dataSourceOptions, registrations, packages, rows, application } = options;
  const dataSource = await new DataSource(dataSourceOptions).initialize();

  try {
    const store = new RemovedContributorDataStore(dataSource, {
      presentKeys: [...registrations.registrations, ...registrations.leftOut, ...packages]
        .map(({ key }) => key)
        .filter((key) => key !== undefined),
      application,
      rows,
    });

    process.exitCode = await runRemovedContributorsCommand({
      args,
      store,
      packages,
      print: (line) => process.stdout.write(`${line}\n`),
    });
  } finally {
    await dataSource.destroy();
  }
}
