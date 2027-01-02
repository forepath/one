import type { FpcConflictRow } from '@forepath/shared/frontend/ui-components';
import type { EntryDifference } from '@forepath/shared/frontend/util-versions';

import type { CustomDataTexts, ProfileKind } from '../types/custom-data.types';

export function customDataTexts(kind: ProfileKind): CustomDataTexts {
  const texts: Record<ProfileKind, CustomDataTexts> = {
    customer: {
      title: $localize`:@@featureAdminProfiles-customDataTitle:Custom data`,
      owner: $localize`:@@featureAdminProfiles-customDataCustomerCardTitle:Customer`,
      ownerIntro: $localize`:@@featureAdminProfiles-customDataFor:Custom data for`,
      entries: $localize`:@@featureAdminProfiles-customDataEntriesCardTitle:Entries`,
      entry: $localize`:@@featureAdminProfiles-customDataItem:Entry`,
      key: $localize`:@@featureAdminProfiles-customDataKeyPlaceholder:Key`,
      value: $localize`:@@featureAdminProfiles-customDataValuePlaceholder:Value`,
      add: $localize`:@@featureAdminProfiles-customDataAdd:Add line`,
      empty: $localize`:@@featureAdminProfiles-customDataNone:No custom data yet.`,
      save: $localize`:@@featureAdminProfiles-customDataSave:Save`,
    },
    employee: {
      title: $localize`:@@featureAdminEmployeeProfiles-customDataTitle:Custom data`,
      owner: $localize`:@@featureAdminEmployeeProfiles-customDataEmployeeCardTitle:Employee`,
      ownerIntro: $localize`:@@featureAdminEmployeeProfiles-customDataFor:Custom data for`,
      entries: $localize`:@@featureAdminEmployeeProfiles-customDataEntriesCardTitle:Entries`,
      entry: $localize`:@@featureAdminEmployeeProfiles-customDataItem:Entry`,
      key: $localize`:@@featureAdminEmployeeProfiles-customDataKeyPlaceholder:Key`,
      value: $localize`:@@featureAdminEmployeeProfiles-customDataValuePlaceholder:Value`,
      add: $localize`:@@featureAdminEmployeeProfiles-customDataAdd:Add line`,
      empty: $localize`:@@featureAdminEmployeeProfiles-customDataNone:No custom data yet.`,
      save: $localize`:@@featureAdminEmployeeProfiles-customDataSave:Save`,
    },
    supplier: {
      title: $localize`:@@featureAdminSupplierProfiles-customDataTitle:Custom data`,
      owner: $localize`:@@featureAdminSupplierProfiles-customDataSupplierCardTitle:Supplier`,
      ownerIntro: $localize`:@@featureAdminSupplierProfiles-customDataFor:Custom data for`,
      entries: $localize`:@@featureAdminSupplierProfiles-customDataEntriesCardTitle:Entries`,
      entry: $localize`:@@featureAdminSupplierProfiles-customDataItem:Entry`,
      key: $localize`:@@featureAdminSupplierProfiles-customDataKeyPlaceholder:Key`,
      value: $localize`:@@featureAdminSupplierProfiles-customDataValuePlaceholder:Value`,
      add: $localize`:@@featureAdminSupplierProfiles-customDataAdd:Add line`,
      empty: $localize`:@@featureAdminSupplierProfiles-customDataNone:No custom data yet.`,
      save: $localize`:@@featureAdminSupplierProfiles-customDataSave:Save`,
    },
  };

  return texts[kind];
}

/** A missing entry is shown as `-`. */
export const toCustomDataConflictRow = ({
  field,
  mine,
  current,
  isMine,
}: EntryDifference<Record<string, string | null>>): FpcConflictRow => ({
  field,
  label: field,
  mine: mine ?? '-',
  current: current ?? '-',
  isMine,
});
