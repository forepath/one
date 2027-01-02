import type { AdminCustomerProfileListItem } from '@decabill/profiles-api';
import {
  getUnavailableLabel,
  dbOpenItem,
  DB_DL_TRUST_SCORE,
  DB_DL_CUSTOM_DATA,
  DB_DL_EDIT,
  DB_DL_DELETE,
  dbCopyIdItem,
} from '@forepath/decabill/frontend/ui-texts';
import type { FpcMenuItem, FpcTableColumn } from '@forepath/shared/frontend/ui-components';

import { getProfileCompleteLabel, trustState } from '../labels/profile-states.labels';

import { countryText } from './country-text.utils';

const personName = ({ firstName, lastName }: AdminCustomerProfileListItem): string =>
  [firstName, lastName].filter(Boolean).join(' ').trim();

/** Company, else person, else an email address. */
export function customerTitle(profile: AdminCustomerProfileListItem): string {
  return (
    profile.company?.trim() ||
    personName(profile) ||
    profile.email?.trim() ||
    profile.userEmail?.trim() ||
    getUnavailableLabel()
  );
}

export function customerColumns(
  countryNames: ReadonlyMap<string, string>,
): FpcTableColumn<AdminCustomerProfileListItem>[] {
  return [
    {
      id: 'trust',
      label: $localize`:@@featureAdminProfiles-colTrust:Trust`,
      type: 'state',
      state: (profile) => trustState(profile.trustLevel),
    },
    {
      id: 'name',
      label: $localize`:@@featureAdminProfiles-colCustomer:Customer`,
      value: (profile) => customerTitle(profile),
      required: true,
      priority: 1,
    },
    {
      id: 'customerNumber',
      label: $localize`:@@featureAdminProfiles-colCustomerNumber:Customer no.`,
      value: (profile) => profile.customerNumber ?? '',
      mono: true,
      priority: 1,
    },
    {
      id: 'complete',
      label: $localize`:@@featureAdminProfiles-colProfile:Profile`,
      value: (profile) => getProfileCompleteLabel(profile.isComplete),
      priority: 2,
    },
    {
      id: 'user',
      label: $localize`:@@featureAdminProfiles-colUser:User`,
      value: (profile) => profile.userEmail?.trim() || getUnavailableLabel(),
      priority: 2,
    },
    {
      id: 'contact',
      label: $localize`:@@featureAdminProfiles-colContact:Contact`,
      value: (profile) => (profile.company?.trim() ? personName(profile) : ''),
      priority: 3,
      // DB-02: secondary columns off by default (column chooser) so the list fits 1440 px with ⋮ visible.
      hidden: true,
    },
    {
      id: 'country',
      label: $localize`:@@featureAdminProfiles-colCountry:Country`,
      value: (profile) => countryText(countryNames, profile.country),
      priority: 3,
    },
    {
      id: 'currency',
      label: $localize`:@@featureAdminProfiles-colCurrency:Currency`,
      value: (profile) => profile.effectiveCurrency ?? '',
      mono: true,
      priority: 3,
      hidden: true,
    },
    {
      id: 'updated',
      label: $localize`:@@featureAdminProfiles-colUpdated:Updated`,
      value: (profile) => profile.updatedAt,
      priority: 3,
      hidden: true,
    },
  ];
}

export const customerRowMenu = (): FpcMenuItem[] => [
  dbOpenItem(),
  { id: 'trust', label: DB_DL_TRUST_SCORE, icon: 'shield-check' },
  { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
  { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
  { id: 'delete', label: DB_DL_DELETE, icon: 'trash', danger: true, dividerBefore: true },
  dbCopyIdItem(),
];
