export interface Table<T> {
  find: (match: (row: T) => boolean) => T[];
  get: (id: string) => T | null;
  save: (row: T) => T;
  patch: (id: string, data: object) => void;
}

/** Rows are copied in and out, like those of a database. */
export function table<T extends object>(rows: Map<string, T>, key: keyof T & string): Table<T> {
  const copy = (row: T): T => structuredClone(row);

  return {
    find: (match: (row: T) => boolean) => [...rows.values()].filter(match).map(copy),
    get: (id: string) => (rows.has(id) ? copy(rows.get(id) as T) : null),
    save: (row: T) => {
      rows.set(row[key] as string, copy(row));

      return row;
    },
    patch: (id: string, data: object) => {
      const row = rows.get(id);

      if (row) rows.set(id, copy({ ...row, ...data }));
    },
  };
}
