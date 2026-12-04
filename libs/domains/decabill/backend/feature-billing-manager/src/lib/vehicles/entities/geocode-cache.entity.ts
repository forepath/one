import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Cached geocoding answer (keeps the load on the Nominatim server low, per its usage policy). */
@Entity('billing_geocode_cache')
export class GeocodeCacheEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'cache_key' })
  cacheKey!: string;

  @Column({ type: 'jsonb' })
  result!: unknown;

  @Column({ type: 'timestamptz', name: 'created_at', default: () => 'now()' })
  createdAt!: Date;
}
