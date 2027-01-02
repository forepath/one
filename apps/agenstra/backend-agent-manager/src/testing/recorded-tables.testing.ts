import { randomUUID } from 'node:crypto';

import type { RecordedCalls } from './recorded-calls.testing';

type Row = Record<string, unknown>;

interface Operator {
  type: string;
  child?: Operator;
  value: unknown;
}

const isOperator = (value: unknown): value is Operator =>
  typeof value === 'object' && value !== null && '@instanceof' in value;

function matchesValue(actual: unknown, expected: unknown): boolean {
  if (!isOperator(expected)) return actual === expected;

  if (expected.type === 'in') return (expected.value as unknown[]).includes(actual);

  if (expected.type === 'isNull') return actual === null || actual === undefined;

  return !matchesValue(actual, expected.child);
}

const describeWhere = (where: unknown): unknown =>
  JSON.parse(
    JSON.stringify(where ?? null, (_key, value) =>
      isOperator(value) ? `${value.type}(${value.child ? value.child.type : (value.value ?? '')})` : value,
    ),
  );

/** One table in memory with the methods of a repository of TypeORM that the agent manager uses. */
export class RecordedTable {
  readonly rows: Row[] = [];

  constructor(
    private readonly name: string,
    private readonly calls: RecordedCalls,
  ) {}

  create(fields: Row): Row {
    return { ...fields };
  }

  async find(options: { where?: Row | Row[] } = {}): Promise<Row[]> {
    this.calls.record(`${this.name}.find`, describeWhere(options.where));

    return this.select(options.where);
  }

  async findOne(options: { where: Row }): Promise<Row | null> {
    this.calls.record(`${this.name}.findOne`, describeWhere(options.where));

    return this.select(options.where)[0] ?? null;
  }

  async count(options: { where?: Row } = {}): Promise<number> {
    return this.select(options.where).length;
  }

  /** Writes down what is different from the stored row. */
  async save(row: Row): Promise<Row> {
    const stored = this.rows.find(({ id }) => id === row['id']);
    const change = Object.fromEntries(
      Object.entries(row).filter(([key, value]) => JSON.stringify(stored?.[key]) !== JSON.stringify(value)),
    );

    this.calls.record(`${this.name}.save`, stored ? row['id'] : 'new', change);

    if (stored) {
      Object.assign(stored, row);

      return { ...stored };
    }

    const created = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...row };

    this.rows.push(created);

    return { ...created };
  }

  async update(where: Row | string, change: Row): Promise<void> {
    this.calls.record(`${this.name}.update`, where, change);

    for (const row of this.stored(typeof where === 'string' ? { id: where } : where)) Object.assign(row, change);
  }

  async upsert(row: Row): Promise<void> {
    this.calls.record(`${this.name}.upsert`, row);
  }

  async remove(row: Row): Promise<void> {
    this.calls.record(`${this.name}.remove`, row['id']);
    this.rows.splice(
      this.rows.findIndex(({ id }) => id === row['id']),
      1,
    );
  }

  private select(where?: Row | Row[]): Row[] {
    return this.stored(where).map((row) => ({ ...row }));
  }

  private stored(where: Row | Row[] = {}): Row[] {
    const conditions = Array.isArray(where) ? where : [where];

    return this.rows.filter((row) =>
      conditions.some((condition) =>
        Object.entries(condition).every(([key, expected]) => matchesValue(row[key], expected)),
      ),
    );
  }
}
