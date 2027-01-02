import type {
  ContributorQuickSearchKinds,
  QuickSearchLink,
  QuickSearchTarget,
} from '@forepath/shared/frontend/util-contributor-ui';

const detailPage =
  (path: string) =>
  ({ id }: QuickSearchTarget): QuickSearchLink => ({ commands: [path, id] });

/** Only staff find these records, so there is no page for customers. */
export const profilesQuickSearch = (): ContributorQuickSearchKinds => ({
  'customer-profiles': {
    label: $localize`:@@featureContainer-adminProfiles:Customers`,
    icon: 'person-badge',
    link: detailPage('/administration/customer-profiles'),
  },
  'supplier-profiles': {
    label: $localize`:@@featureContainer-adminSupplierProfiles:Suppliers`,
    icon: 'shop',
    link: detailPage('/administration/supplier-profiles'),
  },
  'employee-profiles': {
    label: $localize`:@@featureContainer-adminEmployeeProfiles:Employees`,
    icon: 'person-vcard',
    link: detailPage('/administration/employee-profiles'),
  },
});
