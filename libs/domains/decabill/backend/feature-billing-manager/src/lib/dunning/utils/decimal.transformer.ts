import type { ValueTransformer } from 'typeorm';

/** Postgres `decimal` arrives as string; dunning entities work with numbers. */
export const decimalTransformer: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | number | null) => (value === null || value === undefined ? 0 : Number(value)),
};

export const nullableDecimalTransformer: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | number | null) => (value === null || value === undefined ? null : Number(value)),
};
