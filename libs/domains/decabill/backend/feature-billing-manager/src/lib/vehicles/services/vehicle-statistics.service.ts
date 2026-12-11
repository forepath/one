import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { VehicleStatisticsQueryDto, VehicleStatisticsResponseDto } from '../dto/vehicle.dto';
import { roundMoney, tenantCondition, type VehicleViewScope } from '../utils/vehicle-scope.util';

const MAX_RANGE_DAYS = 3_700;

/**
 * Fleet statistics for a period: distance by trip type (private share = basis of the private use under the logbook
 * method), driving time, costs (fuel / charging entries that book themselves + supplier invoice lines of a vehicle),
 * cost per km, consumption, billed travel and accidents. Amounts are converted into the viewer's functional currency
 * at the document date; amounts without a rate are left out and listed per currency.
 */
@Injectable()
export class VehicleStatisticsService {
  constructor(private readonly dataSource: DataSource) {}

  /** `includeCosts`: the caller may see internal employee costs (driver time at the drivers' cost rates). */
  async statistics(
    scope: VehicleViewScope,
    query: VehicleStatisticsQueryDto,
    includeCosts = false,
  ): Promise<VehicleStatisticsResponseDto> {
    const from = query.from.slice(0, 10);
    const to = query.to.slice(0, 10);

    if (from > to) {
      throw new BadRequestException('from must not be after to');
    }

    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > MAX_RANGE_DAYS) {
      throw new BadRequestException('The period is limited to ten years');
    }

    const currency = (process.env.BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY || 'EUR').trim().toUpperCase();
    const base: unknown[] = [from, to, currency];
    const scoped = (alias: string, params: unknown[]) => {
      const p = [...params];
      const condition = tenantCondition(scope, alias, p);

      if (query.vehicleId) {
        p.push(query.vehicleId);

        return { params: p, where: `${condition} AND ${alias}.vehicle_id = $${p.length}` };
      }

      return { params: p, where: condition };
    };
    const trips = scoped('t', base);
    // `$3` (target currency) is bound for every query; queries without a conversion reference it as a no-op so
    // Postgres can infer the type of every bound parameter.
    const CURRENCY_PARAM = `$3::text IS NOT NULL`;
    const tripWhere = `${trips.where} AND t.status <> 'voided' AND t.started_at >= $1::date AND t.started_at < ($2::date + 1) AND ${CURRENCY_PARAM}`;
    const fuel = scoped('f', base);
    const fuelWhere = `${fuel.where} AND f.voided_at IS NULL AND f.fueled_at >= $1::date AND f.fueled_at < ($2::date + 1) AND ${CURRENCY_PARAM}`;
    const lineParams: unknown[] = [...base];
    const lineWhere = [tenantCondition(scope, 'p', lineParams)];

    if (query.vehicleId) {
      lineParams.push(query.vehicleId);
      lineWhere.push(`l.vehicle_id = $${lineParams.length}`);
    }

    const supplierWhere = `${lineWhere.join(' AND ')} AND s.status NOT IN ('draft', 'void')
      AND COALESCE(s.issue_date, s.issued_at::date) BETWEEN $1::date AND $2::date AND l.vehicle_id IS NOT NULL`;
    const accidents = scoped('a', base);
    const accidentWhere = `${accidents.where} AND a.occurred_at >= $1::date AND a.occurred_at < ($2::date + 1)`;
    const [tripKpis] = await this.dataSource.query(
      `SELECT COALESCE(SUM(t.end_odometer_km - t.start_odometer_km), 0)::int AS distance,
              COALESCE(SUM(t.end_odometer_km - t.start_odometer_km) FILTER (WHERE t.trip_type = 'business'), 0)::int AS business,
              COALESCE(SUM(t.end_odometer_km - t.start_odometer_km) FILTER (WHERE t.trip_type = 'private'), 0)::int AS private,
              COALESCE(SUM(t.end_odometer_km - t.start_odometer_km) FILTER (WHERE t.trip_type = 'commute'), 0)::int AS commute,
              COUNT(*)::int AS trips,
              COALESCE(SUM(EXTRACT(EPOCH FROM (t.ended_at - t.started_at)) / 60), 0)::int AS minutes,
              COALESCE(SUM(billing_fx_convert(t.billed_amount_net, COALESCE(p.billing_currency, p.currency, 'EUR'), $3, t.billed_at::date))
                FILTER (WHERE t.billed_amount_net IS NOT NULL), 0) AS billed
         FROM billing_vehicle_trips t LEFT JOIN billing_projects p ON p.id = t.project_id
        WHERE ${tripWhere}`,
      trips.params,
    );
    const costRows: Array<{
      kind: string;
      vehicle_id: string;
      month: string;
      converted: string | null;
      amount: string;
      currency: string;
    }> = await this.dataSource.query(
      `SELECT 'fuel' AS kind, f.vehicle_id, TO_CHAR(f.fueled_at, 'YYYY-MM') AS month, f.currency,
                f.amount_net AS amount, billing_fx_convert(f.amount_net, f.currency, $3, f.fueled_at::date) AS converted
           FROM billing_vehicle_fuel_entries f
          WHERE ${fuelWhere} AND f.payment_method <> 'supplier_invoice' AND f.supplier_invoice_id IS NULL`,
      fuel.params,
    );
    const supplierRows: typeof costRows = await this.dataSource.query(
      `SELECT 'supplier' AS kind, l.vehicle_id, TO_CHAR(COALESCE(s.issue_date, s.issued_at::date), 'YYYY-MM') AS month,
              s.currency, l.line_net AS amount,
              billing_fx_convert(l.line_net, s.currency, $3, COALESCE(s.issue_date, s.issued_at::date)) AS converted
         FROM billing_supplier_invoice_line_items l
         JOIN billing_supplier_invoices s ON s.id = l.invoice_id
         JOIN billing_supplier_profiles p ON p.id = s.supplier_id
        WHERE ${supplierWhere}`,
      lineParams,
    );
    const energy: Array<{ unit: string; quantity: string; distance: string | null }> = await this.dataSource.query(
      `SELECT f.unit, SUM(f.quantity) AS quantity FROM billing_vehicle_fuel_entries f WHERE ${fuelWhere} GROUP BY f.unit`,
      fuel.params,
    );
    const [accidentKpis] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(billing_fx_convert(COALESCE(a.repair_cost, 0) - COALESCE(a.insurance_reimbursement, 0),
                                              a.currency, $3, a.occurred_at::date)), 0) AS net_cost
         FROM billing_vehicle_accidents a WHERE ${accidentWhere}`,
      accidents.params,
    );
    const tripSeries: Array<{ month: string; distance: number; business: number; private: number }> =
      await this.dataSource.query(
        `SELECT TO_CHAR(t.started_at, 'YYYY-MM') AS month,
                SUM(t.end_odometer_km - t.start_odometer_km)::int AS distance,
                COALESCE(SUM(t.end_odometer_km - t.start_odometer_km) FILTER (WHERE t.trip_type = 'business'), 0)::int AS business,
                COALESCE(SUM(t.end_odometer_km - t.start_odometer_km) FILTER (WHERE t.trip_type = 'private'), 0)::int AS private
           FROM billing_vehicle_trips t WHERE ${tripWhere} GROUP BY 1 ORDER BY 1`,
        trips.params,
      );
    const vehicleParams: unknown[] = [...base];
    const vehicleWhere = [tenantCondition(scope, 'v', vehicleParams)];

    if (query.vehicleId) {
      vehicleParams.push(query.vehicleId);
      vehicleWhere.push(`v.id = $${vehicleParams.length}`);
    }

    const tripByVehicle: Array<{
      vehicle_id: string;
      license_plate: string;
      tenant_id: string;
      distance: number;
      private: number;
    }> = await this.dataSource.query(
      `SELECT v.id AS vehicle_id, v.license_plate, v.tenant_id,
                COALESCE(SUM(t.end_odometer_km - t.start_odometer_km), 0)::int AS distance,
                COALESCE(SUM(t.end_odometer_km - t.start_odometer_km) FILTER (WHERE t.trip_type = 'private'), 0)::int AS private
           FROM billing_vehicles v
           LEFT JOIN billing_vehicle_trips t
             ON t.vehicle_id = v.id AND t.status <> 'voided' AND t.started_at >= $1::date AND t.started_at < ($2::date + 1)
          WHERE ${vehicleWhere.join(' AND ')} AND ${CURRENCY_PARAM}
          GROUP BY v.id, v.license_plate, v.tenant_id`,
      vehicleParams,
    );
    // Business driving time at the frozen internal cost rate of the driver (see `ProjectCostValuationService`).
    const driverRows: Array<{
      month: string;
      converted: string | null;
      amount: string | null;
      currency: string | null;
      unvalued: number;
    }> = includeCosts
      ? await this.dataSource.query(
          `SELECT TO_CHAR(t.started_at, 'YYYY-MM') AS month, t.cost_currency AS currency,
                    SUM(t.cost_rate_net * EXTRACT(EPOCH FROM (t.ended_at - t.started_at)) / 3600) AS amount,
                    SUM(billing_fx_convert(t.cost_rate_net * EXTRACT(EPOCH FROM (t.ended_at - t.started_at)) / 3600,
                        t.cost_currency, $3, t.started_at::date)) AS converted,
                    0::int AS unvalued
               FROM billing_vehicle_trips t
              WHERE ${tripWhere} AND t.trip_type = 'business' AND t.cost_rate_net IS NOT NULL
              GROUP BY 1, 2
             UNION ALL
             SELECT TO_CHAR(t.started_at, 'YYYY-MM') AS month, NULL AS currency, NULL AS amount, NULL AS converted,
                    COALESCE(SUM(EXTRACT(EPOCH FROM (t.ended_at - t.started_at)) / 60), 0)::int AS unvalued
               FROM billing_vehicle_trips t
              WHERE ${tripWhere} AND t.trip_type = 'business' AND t.cost_rate_net IS NULL
              GROUP BY 1`,
          trips.params,
        )
      : [];
    const byType: Array<{ trip_type: string; distance: number; trips: number }> = await this.dataSource.query(
      `SELECT t.trip_type, SUM(t.end_odometer_km - t.start_odometer_km)::int AS distance, COUNT(*)::int AS trips
         FROM billing_vehicle_trips t WHERE ${tripWhere} GROUP BY 1 ORDER BY 2 DESC`,
      trips.params,
    );
    const costs = [...costRows, ...supplierRows];
    const unconverted = new Map<string, number>();
    let fuelCost = 0;
    let supplierCost = 0;
    const costByMonth = new Map<string, number>();
    const costByVehicle = new Map<string, number>();

    for (const row of costs) {
      if (row.converted === null || row.converted === undefined) {
        unconverted.set(row.currency, roundMoney((unconverted.get(row.currency) ?? 0) + Number(row.amount)));
        continue;
      }

      const value = Number(row.converted);

      if (row.kind === 'fuel') {
        fuelCost += value;
      } else {
        supplierCost += value;
      }

      costByMonth.set(row.month, (costByMonth.get(row.month) ?? 0) + value);
      costByVehicle.set(row.vehicle_id, (costByVehicle.get(row.vehicle_id) ?? 0) + value);
    }

    let driverTimeCost = 0;
    let driverTimeUnvalued = 0;
    const driverCostByMonth = new Map<string, number>();

    for (const row of driverRows) {
      driverTimeUnvalued += Number(row.unvalued) || 0;

      if (row.amount === null || row.amount === undefined) {
        continue;
      }

      if (row.converted === null || row.converted === undefined) {
        const cur = row.currency ?? currency;

        unconverted.set(cur, roundMoney((unconverted.get(cur) ?? 0) + Number(row.amount)));
        continue;
      }

      driverTimeCost += Number(row.converted);
      driverCostByMonth.set(row.month, (driverCostByMonth.get(row.month) ?? 0) + Number(row.converted));
    }

    const distance = tripKpis?.distance ?? 0;
    const totalCost = roundMoney(fuelCost + supplierCost);
    const months = new Set([...tripSeries.map((s) => s.month), ...costByMonth.keys(), ...driverCostByMonth.keys()]);
    const series = [...months].sort().map((month) => {
      const trip = tripSeries.find((s) => s.month === month);

      return {
        month,
        distanceKm: trip?.distance ?? 0,
        businessKm: trip?.business ?? 0,
        privateKm: trip?.private ?? 0,
        costNet: roundMoney(costByMonth.get(month) ?? 0),
        driverTimeCostNet: includeCosts ? roundMoney(driverCostByMonth.get(month) ?? 0) : null,
      };
    });
    const energyQuantity: Record<string, number> = {};
    const averageConsumption: Record<string, number | null> = {};

    for (const row of energy) {
      energyQuantity[row.unit] = Math.round(Number(row.quantity) * 1000) / 1000;
      averageConsumption[row.unit] = distance > 0 ? Math.round((Number(row.quantity) * 10_000) / distance) / 100 : null;
    }

    const byVehicle = tripByVehicle
      .map((row) => {
        const cost = roundMoney(costByVehicle.get(row.vehicle_id) ?? 0);

        return {
          vehicleId: row.vehicle_id,
          licensePlate: row.license_plate,
          tenantId: row.tenant_id,
          distanceKm: row.distance,
          privateSharePercent: row.distance > 0 ? Math.round((row.private * 1000) / row.distance) / 10 : null,
          costNet: cost,
          costPerKm: row.distance > 0 ? Math.round((cost * 1000) / row.distance) / 1000 : null,
        };
      })
      .filter((row) => row.distanceKm > 0 || row.costNet !== 0)
      .sort((a, b) => b.distanceKm - a.distanceKm);
    const response: VehicleStatisticsResponseDto = {
      from,
      to,
      currency,
      kpis: {
        distanceKm: distance,
        businessKm: tripKpis?.business ?? 0,
        privateKm: tripKpis?.private ?? 0,
        commuteKm: tripKpis?.commute ?? 0,
        privateSharePercent: distance > 0 ? Math.round(((tripKpis?.private ?? 0) * 1000) / distance) / 10 : null,
        trips: tripKpis?.trips ?? 0,
        drivingMinutes: tripKpis?.minutes ?? 0,
        fuelCostNet: roundMoney(fuelCost),
        supplierCostNet: roundMoney(supplierCost),
        totalCostNet: totalCost,
        costPerKm: distance > 0 ? Math.round((totalCost * 1000) / distance) / 1000 : null,
        energyQuantity,
        averageConsumption,
        billedTravelNet: roundMoney(Number(tripKpis?.billed ?? 0)),
        accidents: accidentKpis?.count ?? 0,
        accidentNetCost: roundMoney(Number(accidentKpis?.net_cost ?? 0)),
        driverTimeCostNet: includeCosts ? roundMoney(driverTimeCost) : null,
        driverTimeUnvaluedMinutes: includeCosts ? driverTimeUnvalued : null,
      },
      series,
      byVehicle,
      byTripType: byType.map((row) => ({ tripType: row.trip_type, distanceKm: row.distance, trips: row.trips })),
      unconverted: [...unconverted.entries()].map(([cur, amount]) => ({ currency: cur, amount })),
    };

    if (scope.tenantFilter === null) {
      const byTenant = new Map<string, { distanceKm: number; costNet: number; vehicles: number }>();

      for (const row of byVehicle) {
        const entry = byTenant.get(row.tenantId) ?? { distanceKm: 0, costNet: 0, vehicles: 0 };

        entry.distanceKm += row.distanceKm;
        entry.costNet = roundMoney(entry.costNet + row.costNet);
        entry.vehicles += 1;
        byTenant.set(row.tenantId, entry);
      }

      response.byTenant = [...byTenant.entries()].map(([tenantId, value]) => ({ tenantId, ...value }));
    }

    return response;
  }
}
