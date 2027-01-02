import { Injectable } from '@nestjs/common';

import { InventoryArticlesService } from '../../inventory/services/inventory-articles.service';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class InventoryMetrics implements MetricsCollector {
  readonly area = 'inventory';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly inventoryArticlesService: InventoryArticlesService,
  ) {}

  async collect(tenantId: string): Promise<void> {
    const summary = await this.inventoryArticlesService.summary();
    const labels = { tenant_id: tenantId };

    this.gauges.set('decabill.inventory.articles', summary.articleCount, labels);
    this.gauges.set('decabill.inventory.low_stock', summary.lowStockArticleCount, labels);
    this.gauges.set('decabill.inventory.withdrawal_requests_pending', summary.pendingRequestCount, labels);
    this.gauges.set('decabill.inventory.lendings_open', summary.openLendingCount, labels);
    this.gauges.set('decabill.inventory.lendings_overdue', summary.overdueLendingCount, labels);
    this.gauges.set('decabill.inventory.warehouses', summary.warehouseCount, labels);
  }
}
