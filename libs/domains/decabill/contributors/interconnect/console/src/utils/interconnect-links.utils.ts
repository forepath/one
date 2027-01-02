import { INTERCONNECT_NETWORKS_PAGE_ID } from '../constants/interconnect.constants';

/** Address of the list of networks, in the administration or in the customer's area. */
export function networksPageLink(adminMode: boolean): string[] {
  return adminMode
    ? ['/administration', 'extensions', INTERCONNECT_NETWORKS_PAGE_ID]
    : ['/addons', INTERCONNECT_NETWORKS_PAGE_ID];
}
