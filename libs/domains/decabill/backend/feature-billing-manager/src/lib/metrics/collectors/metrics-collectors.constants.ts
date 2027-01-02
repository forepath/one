import { CostCentersMetrics } from './cost-centers.metrics';
import { DunningMetrics } from './dunning.metrics';
import { InventoryMetrics } from './inventory.metrics';
import { InvoicesMetrics } from './invoices.metrics';
import { LettersMetrics } from './letters.metrics';
import { OffersMetrics } from './offers.metrics';
import { ProfilesMetrics } from './profiles.metrics';
import { ProjectsMetrics } from './projects.metrics';
import { PromotionsMetrics } from './promotions.metrics';
import { SpoolerMetrics } from './spooler.metrics';
import { SubscriptionsMetrics } from './subscriptions.metrics';
import { SupplierInvoicesMetrics } from './supplier-invoices.metrics';
import { VehiclesMetrics } from './vehicles.metrics';

/** One per business area. Each moves into the library of its area. */
export const METRICS_COLLECTORS = [
  InvoicesMetrics,
  SubscriptionsMetrics,
  ProfilesMetrics,
  PromotionsMetrics,
  ProjectsMetrics,
  OffersMetrics,
  SupplierInvoicesMetrics,
  DunningMetrics,
  SpoolerMetrics,
  LettersMetrics,
  InventoryMetrics,
  VehiclesMetrics,
  CostCentersMetrics,
];
