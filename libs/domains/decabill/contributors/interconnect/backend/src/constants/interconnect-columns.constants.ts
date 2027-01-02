import type { ValueTransformer } from 'typeorm';

/** `bigint` columns (ASNs, GRE keys, byte counters) as numbers: every value Interconnect stores fits 2^53. */
export const INTERCONNECT_BIGINT_TRANSFORMER: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | number | null | undefined) => {
    if (value === null || value === undefined) return null;

    const parsed = typeof value === 'number' ? value : Number(value);

    return Number.isFinite(parsed) ? parsed : null;
  },
};
