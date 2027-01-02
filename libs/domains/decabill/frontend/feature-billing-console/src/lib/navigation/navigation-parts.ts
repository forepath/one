import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

import { accountingNavigation } from './accounting.navigation';
import { catalogNavigation } from './catalog.navigation';
import { cloudAccountsNavigation } from './cloud-accounts.navigation';
import { costCentersNavigation } from './cost-centers.navigation';
import { customersNavigation } from './customers.navigation';
import { datevNavigation } from './datev.navigation';
import { documentsNavigation } from './documents.navigation';
import { dunningNavigation } from './dunning.navigation';
import { employeesNavigation } from './employees.navigation';
import { inventoryNavigation } from './inventory.navigation';
import { invoicesNavigation } from './invoices.navigation';
import { offersNavigation } from './offers.navigation';
import { overviewNavigation } from './overview.navigation';
import { projectsNavigation } from './projects.navigation';
import { promotionsNavigation } from './promotions.navigation';
import { spoolerNavigation } from './spooler.navigation';
import { subscriptionsNavigation } from './subscriptions.navigation';
import { suppliersNavigation } from './suppliers.navigation';
import { vehiclesNavigation } from './vehicles.navigation';

/** One file per business area. It moves into the library of the area, which then uses `navigationUi`. */
export const NAVIGATION_PARTS: readonly (() => NavigationPart)[] = [
  accountingNavigation,
  catalogNavigation,
  cloudAccountsNavigation,
  costCentersNavigation,
  customersNavigation,
  datevNavigation,
  documentsNavigation,
  dunningNavigation,
  employeesNavigation,
  inventoryNavigation,
  invoicesNavigation,
  offersNavigation,
  overviewNavigation,
  projectsNavigation,
  promotionsNavigation,
  spoolerNavigation,
  subscriptionsNavigation,
  suppliersNavigation,
  vehiclesNavigation,
];
