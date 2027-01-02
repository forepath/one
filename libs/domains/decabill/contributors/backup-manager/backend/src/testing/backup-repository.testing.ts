/// <reference types="jest" />
import type { ObjectLiteral, Repository } from 'typeorm';

export type TableMock = Record<
  'find' | 'findOne' | 'findAndCount' | 'count' | 'save' | 'create' | 'update' | 'delete' | 'query',
  jest.Mock
> & { createQueryBuilder: jest.Mock; builder: BuilderMock };
export type BuilderMock = Record<string, jest.Mock>;

const CHAINED = [
  'distinctOn',
  'where',
  'andWhere',
  'orderBy',
  'addOrderBy',
  'take',
  'update',
  'set',
  'setParameters',
] as const;

/** A table without a database: remembers what it was asked. */
export function tableMock(overrides: Partial<Record<keyof TableMock, unknown>> = {}): TableMock {
  const builder: BuilderMock = {
    getMany: jest.fn(async () => []),
    execute: jest.fn(async () => ({ affected: 1 })),
  };

  for (const name of CHAINED) builder[name] = jest.fn(() => builder);

  return {
    find: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    findAndCount: jest.fn(async () => [[], 0]),
    count: jest.fn(async () => 0),
    save: jest.fn(async (row: object) => row),
    create: jest.fn((row: object) => row),
    update: jest.fn(async () => ({ affected: 1 })),
    delete: jest.fn(async () => ({ affected: 1 })),
    query: jest.fn(async () => []),
    createQueryBuilder: jest.fn(() => builder),
    builder,
    ...overrides,
  } as TableMock;
}

export function asTable<T extends ObjectLiteral>(table: TableMock): Repository<T> {
  return table as unknown as Repository<T>;
}
