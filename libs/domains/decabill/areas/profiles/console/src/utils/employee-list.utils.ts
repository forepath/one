import { type AdminEmployeeProfileListItem } from '@decabill/profiles-api';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import { getUnavailableLabel } from '@forepath/decabill/frontend/ui-texts';
import { type FpcTableColumn } from '@forepath/shared/frontend/ui-components';

import { getCustomerTrustLevelLabel } from '../labels/profile-states.labels';
import { profileCompleteState } from '../labels/profile-states.labels';

import { countryText } from './country-text.utils';

export function employeeTitle(profile: AdminEmployeeProfileListItem): string {
  const name = [profile.firstName, profile.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');

  return name || profile.email?.trim() || profile.userEmail?.trim() || getUnavailableLabel();
}

/** Current role of the account, or that the account was deleted. */
export function employeeRoleLabel({ userRole }: AdminEmployeeProfileListItem): string {
  switch (userRole) {
    case 'admin':
      return $localize`:@@featureAdminEmployeeProfiles-roleAdmin:Admin`;
    case 'manager':
      return $localize`:@@featureAdminEmployeeProfiles-roleManager:Manager`;
    case 'user':
      return $localize`:@@featureAdminEmployeeProfiles-roleUser:User`;
    default:
      return $localize`:@@featureAdminEmployeeProfiles-roleDeleted:Deleted account`;
  }
}

function internalRateLabel(profile: AdminEmployeeProfileListItem): string {
  if (profile.hourlyCostRateNet === null || profile.hourlyCostRateNet === undefined) {
    return $localize`:@@featureAdminEmployeeProfiles-noRate:None`;
  }

  return formatBillingMoney(profile.hourlyCostRateNet, profile.hourlyCostRateCurrency);
}

export function employeeColumns(
  countryNames: ReadonlyMap<string, string>,
): FpcTableColumn<AdminEmployeeProfileListItem>[] {
  return [
    {
      id: 'status',
      label: $localize`:@@featureAdminEmployeeProfiles-colStatus:Status`,
      type: 'state',
      state: (profile) => profileCompleteState(profile.isComplete),
    },
    {
      id: 'name',
      label: $localize`:@@featureAdminEmployeeProfiles-colEmployee:Employee`,
      value: (profile) => employeeTitle(profile),
      required: true,
      priority: 1,
    },
    {
      id: 'employeeNumber',
      label: $localize`:@@featureAdminEmployeeProfiles-colEmployeeNumber:Employee no.`,
      value: (profile) => profile.employeeNumber ?? '',
      mono: true,
      priority: 1,
    },
    {
      id: 'account',
      label: $localize`:@@featureAdminEmployeeProfiles-colAccount:Account`,
      value: (profile) => profile.userEmail ?? '',
      priority: 2,
    },
    {
      id: 'role',
      label: $localize`:@@featureAdminEmployeeProfiles-colRole:Role`,
      value: (profile) => employeeRoleLabel(profile),
      priority: 2,
    },
    {
      id: 'email',
      label: $localize`:@@featureAdminEmployeeProfiles-colEmail:Email`,
      value: (profile) => profile.email ?? '',
      priority: 3,
    },
    {
      id: 'internalRate',
      label: $localize`:@@featureAdminEmployeeProfiles-colInternalRate:Internal rate`,
      value: (profile) => internalRateLabel(profile),
      priority: 2,
    },
    {
      id: 'country',
      label: $localize`:@@featureAdminProfiles-colCountry:Country`,
      value: (profile) => countryText(countryNames, profile.country),
      priority: 3,
    },
    {
      id: 'updated',
      label: $localize`:@@featureAdminProfiles-colUpdated:Updated`,
      value: (profile) => profile.updatedAt,
      priority: 3,
    },
    {
      id: 'trust',
      label: $localize`:@@featureProfileTrust-colTrust:Trust`,
      value: (profile) =>
        profile.trustScore != null
          ? `${getCustomerTrustLevelLabel(profile.trustLevel)} (${profile.trustScore})`
          : getCustomerTrustLevelLabel(null),
      priority: 2,
    },
  ];
}
