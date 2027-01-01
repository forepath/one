import { execFile } from 'node:child_process';

const LITERAL = /:'(\w+)'/g;

/**
 * Runs SQL in the database container of a local product. The container knows its own login data, so nothing has to read
 * them here. Values go in as `:'name'`, and psql quotes them.
 */
export function query(container, sql, values = {}, run = execFile) {
  const missing = [...sql.matchAll(LITERAL)]
    .map(([, name]) => name)
    .filter((name) => !(name in values));

  if (missing.length > 0) throw new Error(`No value for ${missing.join(', ')}`);

  const variables = Object.entries(values).flatMap(([name, value]) => [
    '-v',
    `${name}=${value}`,
  ]);

  return new Promise((resolve, reject) => {
    const child = run(
      'docker',
      [
        'exec',
        '-i',
        container,
        'sh',
        '-c',
        'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qAt -F "|" -v ON_ERROR_STOP=1 "$@"',
        'psql',
        ...variables,
      ],
      (error, stdout, stderr) =>
        error
          ? reject(new Error(stderr.trim() || error.message))
          : resolve(
              stdout
                .split('\n')
                .filter(Boolean)
                .map((line) => line.split('|')),
            ),
    );

    child.stdin.end(sql);
  });
}
