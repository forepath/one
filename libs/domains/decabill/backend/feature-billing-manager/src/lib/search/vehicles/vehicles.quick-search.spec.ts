import type { DataSource } from 'typeorm';

import { createSqlDataSource, readQuickSearchSql } from '../testing/search-sql.testing';

import { vehicleQuickSearchSources } from './vehicles.quick-search';

describe('search for vehicles', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createSqlDataSource();
  });

  it('finds these records', () => {
    expect(readQuickSearchSql(dataSource, vehicleQuickSearchSources())).toMatchInlineSnapshot(`
      {
        "admin vehicles": {
          "looksIn": "vehicle.license_plate, REPLACE(REPLACE(vehicle.license_plate, ' ', ''), '-', ''), vehicle.vehicle_number, vehicle.vin, vehicle.make, vehicle.model",
          "sql": "SELECT "vehicle"."id" AS "id", "vehicle"."license_plate" AS "title", CONCAT_WS(' ', "vehicle"."make", "vehicle"."model") AS "subtitle", "vehicle"."vehicle_number" AS "number" FROM "billing_vehicles" "vehicle" WHERE "vehicle"."tenant_id" = 'tenant-a' ORDER BY "vehicle"."updated_at" DESC",
        },
      }
    `);
  });
});
