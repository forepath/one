/// <reference types="jest" />
import type { Repository } from 'typeorm';

type RepositoryMock = Record<string, jest.Mock>;

/** A table without rows. What a test needs differently goes into the overrides. */
export function tableMock(overrides: RepositoryMock = {}): RepositoryMock {
  return {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    delete: jest.fn().mockResolvedValue({}),
    save: jest.fn(async (entity) => entity),
    create: jest.fn((entity) => entity),
    ...overrides,
  };
}

export const asTable = (table: RepositoryMock): Repository<never> => table as unknown as Repository<never>;
