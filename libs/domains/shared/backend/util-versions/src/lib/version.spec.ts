import { Column, Entity, PrimaryColumn } from 'typeorm';

import { version } from './version';

class Base {
  @PrimaryColumn()
  id!: string;

  @Column({ type: 'varchar' })
  name!: string;
}

@Entity()
class Offer extends Base {
  @Column({ type: 'numeric', precision: 10, scale: 2 })
  price!: number | string | null;

  @Column({ type: 'jsonb', nullable: true })
  options?: Record<string, unknown> | null;

  @Column({ type: 'varchar', select: false, nullable: true })
  secret?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  measuredAt?: Date | null;
}

describe('version', () => {
  const OFFER_VERSION = version(Offer, ['name', 'price', 'options']);
  const offer = (change: Partial<Offer> = {}): Offer =>
    Object.assign(new Offer(), { id: '1', name: 'Website', price: '10.50', options: { a: 1, b: 2 }, ...change });

  it('changes with every field that a person can edit', () => {
    const before = OFFER_VERSION.of(offer());

    for (const change of [{ name: 'Shop' }, { price: '10.51' }, { options: { a: 1, b: 3 } }, { options: null }]) {
      expect(OFFER_VERSION.of(offer(change))).not.toBe(before);
    }
  });

  it('stays the same when a job stores a measured value', () => {
    expect(OFFER_VERSION.of(offer({ measuredAt: new Date() }))).toBe(OFFER_VERSION.of(offer()));
  });

  it('is the same right after saving and after loading', () => {
    const loaded = OFFER_VERSION.of(offer());

    expect(OFFER_VERSION.of(offer({ price: 10.5 }))).toBe(loaded);
    expect(OFFER_VERSION.of(offer({ options: { b: 2, a: 1, c: undefined } }))).toBe(loaded);
    expect(OFFER_VERSION.of(offer({ options: undefined }))).toBe(OFFER_VERSION.of(offer({ options: null })));
  });

  it('does not reveal its fields, and differs between tables', () => {
    expect(OFFER_VERSION.of(offer())).toMatch(/^[\w-]{22}$/);
    expect(version(Offer, ['name']).of(offer())).not.toBe(OFFER_VERSION.of(offer()));
  });

  it('only accepts columns', () => {
    expect(() => version(Offer, ['nothing' as never])).toThrow('nothing is not a column');
    expect(() => version(Offer, [])).toThrow('no field');
  });

  it('does not silently ignore a hidden column that was not loaded', () => {
    const SECRET_VERSION = version(Offer, ['secret']);

    expect(() => SECRET_VERSION.of(offer())).toThrow('load the hidden column secret');
    expect(SECRET_VERSION.of(offer({ secret: 'a' }))).not.toBe(SECRET_VERSION.of(offer({ secret: 'b' })));
  });
});
