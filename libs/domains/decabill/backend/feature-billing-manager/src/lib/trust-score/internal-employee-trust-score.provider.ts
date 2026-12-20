import { Injectable } from '@nestjs/common';

import { EmployeeActivityRepository } from '../repositories/employee-activity.repository';
import { EmployeeProfilesRepository } from '../repositories/employee-profiles.repository';
import { EmployeeProfilesService } from '../services/employee-profiles.service';
import { VehicleLicenceCheckResult } from '../vehicles/constants/vehicle.constants';

import type { TrustScoreProvider } from './trust-score-provider.interface';
import { EMPLOYEE_TRUST_SCORE_FACTOR_CONFIG as CONFIG } from './trust-score.constants';
import type { CustomerTrustScoreFactor, TrustScoreSubject } from './trust-score.types';

const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/** ISO date (YYYY-MM-DD) of today in UTC, comparable with Postgres `date` text. */
function todayIso(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Employee trust from the profile data and what the account did: regular time tracking, driving licence checks,
 * accidents with own or shared fault, unclassified logbook trips.
 */
@Injectable()
export class InternalEmployeeTrustScoreProvider implements TrustScoreProvider {
  readonly id = 'internal_employee';
  readonly kinds = ['employee'] as const;

  constructor(
    private readonly employeeProfilesRepository: EmployeeProfilesRepository,
    private readonly employeeActivityRepository: EmployeeActivityRepository,
    private readonly employeeProfilesService: EmployeeProfilesService,
  ) {}

  async evaluate(subjectKey: string, subject?: TrustScoreSubject): Promise<CustomerTrustScoreFactor[]> {
    const profile = subject?.profileId
      ? await this.employeeProfilesRepository.findByIdOrThrow(subject.profileId)
      : await this.employeeProfilesRepository.findByUserId(subjectKey);

    if (!profile) {
      return [];
    }

    const now = new Date();
    const accidentsSince = new Date(now);

    accidentsSince.setUTCMonth(accidentsSince.getUTCMonth() - CONFIG.accidents.windowMonths);

    const stats = await this.employeeActivityRepository.trustStats(profile.userId, {
      trackingWindowMonths: CONFIG.regularTimeTracking.windowMonths,
      accidentsSince,
    });
    const factors: CustomerTrustScoreFactor[] = [];
    const push = (factor: Omit<CustomerTrustScoreFactor, 'source'>): void => {
      factors.push({ ...factor, source: this.id });
    };

    if (this.employeeProfilesService.isProfileComplete(profile)) {
      push({
        id: CONFIG.profileComplete.id,
        label: 'Complete employee profile',
        description: 'Name, address and email of the employee are on file.',
        points: CONFIG.profileComplete.points,
      });
    }

    if (profile.hourlyCostRateNet != null && Number(profile.hourlyCostRateNet) > 0) {
      push({
        id: CONFIG.hourlyRateSet.id,
        label: 'Internal hourly rate set',
        description: 'Project costs of the employee can be valued.',
        points: CONFIG.hourlyRateSet.points,
      });
    }

    if (stats.trackedMonths >= CONFIG.regularTimeTracking.minMonths) {
      push({
        id: CONFIG.regularTimeTracking.id,
        label: 'Regular time tracking',
        description: `Time was recorded in ${plural(stats.trackedMonths, 'month')} of the last ${CONFIG.regularTimeTracking.windowMonths}.`,
        points: CONFIG.regularTimeTracking.points,
        metadata: { months: stats.trackedMonths, windowMonths: CONFIG.regularTimeTracking.windowMonths },
      });
    }

    const licence = stats.latestLicenceCheck;

    if (licence) {
      const today = todayIso(now);
      const resultOk = licence.result === VehicleLicenceCheckResult.VALID;
      const checkCurrent = licence.nextCheckDue >= today;
      const licenceCurrent = !licence.licenceExpiresOn || licence.licenceExpiresOn >= today;

      if (resultOk && checkCurrent && licenceCurrent) {
        push({
          id: CONFIG.licenceValid.id,
          label: 'Driving licence checked',
          description: 'The latest driving licence check is valid and not overdue.',
          points: CONFIG.licenceValid.points,
          metadata: { nextCheckDue: licence.nextCheckDue },
        });
      } else {
        push({
          id: CONFIG.licenceIssue.id,
          label: 'Driving licence issue',
          description: !resultOk
            ? `The latest driving licence check returned "${licence.result}".`
            : !licenceCurrent
              ? 'The driving licence has expired.'
              : 'The next driving licence check is overdue.',
          points: CONFIG.licenceIssue.points,
          metadata: { result: licence.result, nextCheckDue: licence.nextCheckDue },
        });
      }
    }

    const accidentsApplied = Math.min(stats.faultAccidents, CONFIG.accidents.cap);

    if (accidentsApplied > 0) {
      push({
        id: CONFIG.accidents.id,
        label: 'Accidents',
        description: `${plural(stats.faultAccidents, 'accident')} with own or shared fault in the last ${CONFIG.accidents.windowMonths} months.`,
        points: accidentsApplied * CONFIG.accidents.points,
        metadata: { count: stats.faultAccidents, appliedCount: accidentsApplied },
      });
    }

    const tripsApplied = Math.min(stats.incompleteTrips, CONFIG.incompleteTrips.cap);

    if (tripsApplied > 0) {
      push({
        id: CONFIG.incompleteTrips.id,
        label: 'Incomplete logbook trips',
        description: `${plural(stats.incompleteTrips, 'trip')} still miss mandatory logbook details.`,
        points: tripsApplied * CONFIG.incompleteTrips.points,
        metadata: { count: stats.incompleteTrips, appliedCount: tripsApplied },
      });
    }

    return factors;
  }
}
