import { randomUUID } from 'node:crypto';

type Row = { id: string };

export interface MemoryTable<T> {
  rows: T[];
  add(data: object): T;
  patch(id: string, data: object): void;
  drop(id: string): void;
  list(match?: (row: T) => boolean): T[];
}

/** Rows in memory; every read is a copy, as from the database. */
export function memoryTable<T extends Row>(defaults: object = {}): MemoryTable<T> {
  const rows: T[] = [];

  return {
    rows,
    add: (data: object): T => {
      const row = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...defaults, ...data } as never;

      rows.push(row);

      return { ...(row as T) };
    },
    patch: (id: string, data: object): void => {
      Object.assign(rows.find((row) => row.id === id) ?? {}, data);
    },
    drop: (id: string): void => {
      const index = rows.findIndex((row) => row.id === id);

      if (index >= 0) rows.splice(index, 1);
    },
    list: (match: (row: T) => boolean = () => true): T[] => rows.filter(match).map((row) => ({ ...row })),
  };
}
