/// <reference types="jest" />
import type { Repository } from 'typeorm';

type TableMock = Record<string, jest.Mock>;

/** Conditions of a query are only collected. */
export function queryMock(results: TableMock = {}): TableMock {
  const query: TableMock = {};

  for (const name of [
    'select',
    'update',
    'set',
    'where',
    'andWhere',
    'orderBy',
    'insert',
    'into',
    'values',
    'orIgnore',
  ])
    query[name] = jest.fn(() => query);

  return Object.assign(query, {
    execute: jest.fn(async () => ({ affected: 1 })),
    getMany: jest.fn(async () => []),
    getOne: jest.fn(async () => null),
    getRawMany: jest.fn(async () => []),
    ...results,
  });
}

/** A table without rows; also stands for the manager of a transaction. What a test needs goes into the overrides. */
export function tableMock(overrides: TableMock = {}): TableMock {
  return {
    find: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    exists: jest.fn(async () => false),
    count: jest.fn(async () => 0),
    update: jest.fn(async () => ({ affected: 1 })),
    insert: jest.fn(async () => undefined),
    delete: jest.fn(async () => ({})),
    save: jest.fn(async (entity) => entity),
    create: jest.fn((entity) => entity),
    query: jest.fn(async () => []),
    ...overrides,
  };
}

/** A repository whose transactions work with `manager`. */
export function asTable(table: TableMock, manager: TableMock = tableMock()): Repository<never> {
  return Object.assign(table, {
    manager: { ...manager, transaction: async (work: (own: TableMock) => Promise<unknown>) => await work(manager) },
  }) as unknown as Repository<never>;
}
