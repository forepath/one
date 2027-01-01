import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { ArticleOrdersService } from '../shop/services/article-orders.service';

export interface ArticleOrderBackorderPayload {
  tenantId: string;
}

@Injectable()
export class ArticleOrderBackorderFinder implements JobFinder<FoundPayload<ArticleOrderBackorderPayload>> {
  constructor(private readonly articleOrders: ArticleOrdersService) {}

  async find(): Promise<Array<FoundPayload<ArticleOrderBackorderPayload>>> {
    const due =
      (await this.articleOrders.findBackorderedIds()).length > 0 ||
      (await this.articleOrders.findUnsyncedConfirmedIds()).length > 0;

    return due ? [{}] : [];
  }
}

@Injectable()
export class ArticleOrderBackorderRunner implements JobRunner<ArticleOrderBackorderPayload> {
  private readonly logger = new Logger(ArticleOrderBackorderRunner.name);

  constructor(private readonly articleOrders: ArticleOrdersService) {}

  async run(): Promise<void> {
    for (const orderId of await this.articleOrders.findBackorderedIds()) {
      await this.articleOrders
        .retryBackorder(orderId)
        .catch((error: Error) =>
          this.logger.warn(`Retrying backordered article order ${orderId} failed: ${error.message}`),
        );
    }

    // Repair: confirmed orders whose status sync failed after a request decision or shipping.
    for (const orderId of await this.articleOrders.findUnsyncedConfirmedIds()) {
      await this.articleOrders
        .syncFulfilment(orderId)
        .catch((error: Error) => this.logger.warn(`Syncing article order ${orderId} failed: ${error.message}`));
    }
  }
}

/** Retries the backordered article orders of a tenant, oldest first. One job, because first come is first served. */
export const articleOrderBackorderJob = defineJob<ArticleOrderBackorderPayload>({
  name: 'article-order-backorder',
  queue: 'services',
  schedule: { every: '5m', setting: 'ARTICLE_ORDER_BACKORDER_INTERVAL_MS' },
  per: 'tenant',
  find: ArticleOrderBackorderFinder,
  run: ArticleOrderBackorderRunner,
  id: ({ tenantId }) => ['article-order-backorder', tenantId],
  timeout: '30m',
});
