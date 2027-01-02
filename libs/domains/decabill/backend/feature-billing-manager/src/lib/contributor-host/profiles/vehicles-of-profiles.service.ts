import {
  EMPLOYEE_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type EmployeeOverviewCounts,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { VehicleLicenceCheckResult } from '../../vehicles/constants/vehicle.constants';

import { plural, queryOf, type Row, toNumber } from './profile-counts.utils';

const source = TrustFactorSource.EMPLOYEE;

/** What an employee did as a driver. */
@Injectable()
export class VehiclesOfProfilesService implements ProfileContribution {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForEmployee({ userId }: { userId: string }): Promise<Partial<EmployeeOverviewCounts>> {
    const [[trips], [fuel], [accidents], latest] = await Promise.all([
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS total, COALESCE(SUM(GREATEST(end_odometer_km - start_odometer_km, 0)), 0) AS km
           FROM billing_vehicle_trips
          WHERE driver_user_id = $1 AND tenant_id = $2 AND status <> 'voided'
            AND started_at >= now() - interval '12 months'`,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS total FROM billing_vehicle_fuel_entries
          WHERE driver_user_id = $1 AND tenant_id = $2 AND voided_at IS NULL
            AND fueled_at >= now() - interval '12 months'`,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS total FROM billing_vehicle_accidents
          WHERE driver_user_id = $1 AND tenant_id = $2 AND occurred_at >= now() - interval '12 months'`,
      ),
      this.findLatestLicenceCheck(userId),
    ]);

    return {
      tripsLast12Months: toNumber(trips?.['total']),
      kmLast12Months: toNumber(trips?.['km']),
      fuelEntriesLast12Months: toNumber(fuel?.['total']),
      accidentsLast12Months: toNumber(accidents?.['total']),
      latestLicenceCheck: latest && {
        result: String(latest['result']),
        checkedOn: String(latest['checked_on']),
        nextCheckDue: String(latest['next_check_due']),
      },
    };
  }

  async listTrustFactors({ kind, userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    if (kind !== 'employee' || !userId) return [];

    const now = new Date();
    const accidentsSince = new Date(now);

    accidentsSince.setUTCMonth(accidentsSince.getUTCMonth() - CONFIG.accidents.windowMonths);

    const [licence, [accidents], [trips]] = await Promise.all([
      this.findLatestLicenceCheck(userId),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS count FROM billing_vehicle_accidents
          WHERE driver_user_id = $1 AND tenant_id = $2 AND fault IN ('own', 'shared') AND occurred_at >= $3`,
        accidentsSince,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS count FROM billing_vehicle_trips
          WHERE driver_user_id = $1 AND tenant_id = $2 AND status = 'incomplete'`,
      ),
    ]);
    const accidentCount = toNumber(accidents?.['count']);
    const accidentsApplied = Math.min(accidentCount, CONFIG.accidents.cap);
    const tripCount = toNumber(trips?.['count']);
    const tripsApplied = Math.min(tripCount, CONFIG.incompleteTrips.cap);

    return [
      // Dates as text, so they compare with those of the database.
      ...(licence ? [this.licenceFactor(licence, now.toISOString().slice(0, 10))] : []),
      ...(accidentsApplied > 0
        ? [
            {
              id: CONFIG.accidents.id,
              label: 'Accidents',
              description: `${plural(accidentCount, 'accident')} with own or shared fault in the last ${CONFIG.accidents.windowMonths} months.`,
              points: accidentsApplied * CONFIG.accidents.points,
              source,
              metadata: { count: accidentCount, appliedCount: accidentsApplied },
            },
          ]
        : []),
      ...(tripsApplied > 0
        ? [
            {
              id: CONFIG.incompleteTrips.id,
              label: 'Incomplete logbook trips',
              description: `${plural(tripCount, 'trip')} still miss mandatory logbook details.`,
              points: tripsApplied * CONFIG.incompleteTrips.points,
              source,
              metadata: { count: tripCount, appliedCount: tripsApplied },
            },
          ]
        : []),
    ];
  }

  private licenceFactor(licence: Row, today: string): TrustScoreFactor {
    const result = String(licence['result']);
    const nextCheckDue = String(licence['next_check_due']);
    const expiresOn = licence['licence_expires_on'] ? String(licence['licence_expires_on']) : null;
    const isValid = result === VehicleLicenceCheckResult.VALID;
    const isExpired = expiresOn !== null && expiresOn < today;

    if (isValid && !isExpired && nextCheckDue >= today) {
      return {
        ...CONFIG.licenceValid,
        label: 'Driving licence checked',
        description: 'The latest driving licence check is valid and not overdue.',
        source,
        metadata: { nextCheckDue },
      };
    }

    return {
      ...CONFIG.licenceIssue,
      label: 'Driving licence issue',
      description: !isValid
        ? `The latest driving licence check returned "${result}".`
        : isExpired
          ? 'The driving licence has expired.'
          : 'The next driving licence check is overdue.',
      source,
      metadata: { result, nextCheckDue },
    };
  }

  private async findLatestLicenceCheck(userId: string): Promise<Row | null> {
    const [latest] = await queryOf(
      this.dataSource,
      userId,
      `SELECT result, checked_on::text AS checked_on, next_check_due::text AS next_check_due,
              licence_expires_on::text AS licence_expires_on
         FROM billing_vehicle_licence_checks WHERE driver_user_id = $1 AND tenant_id = $2
        ORDER BY checked_on DESC, created_at DESC LIMIT 1`,
    );

    return latest ?? null;
  }
}
