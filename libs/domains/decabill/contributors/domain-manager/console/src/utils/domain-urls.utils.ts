import { DOMAINS_PAGE_ID } from '../constants/domain-manager.constants';

/** Address of the add-on, for customers or for the administration. */
export const domainManagerUrl = (apiUrl: string, path: string, adminMode = false): string =>
  `${apiUrl}/${adminMode ? 'admin/billing/' : ''}contributor/addon/domain-manager/${path}`;

/** The list of domains, of the customer or of all customers. */
export const domainsPage = (adminMode: boolean): string[] => [
  adminMode ? '/administration/extensions' : '/addons',
  DOMAINS_PAGE_ID,
];
