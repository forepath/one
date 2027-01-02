import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { KnowledgeEmbeddingIndexService } from '../services/embeddings/knowledge-embedding-index.service';

export interface KnowledgeEmbeddingPayload {
  clientId: string;
  nodeId: string;
  title: string;
  content: string;
}

@Injectable()
export class KnowledgeEmbeddingFinder implements JobFinder<KnowledgeEmbeddingPayload> {
  constructor(private readonly index: KnowledgeEmbeddingIndexService) {}

  async *find(): AsyncIterable<KnowledgeEmbeddingPayload> {
    const batchSize = parseInt(process.env.KNOWLEDGE_EMBEDDINGS_PAGE_BATCH_SIZE ?? '50', 10);

    for (let offset = 0; ; ) {
      const pages = await this.index.findPageIdsBatch(offset, batchSize);

      yield* pages;

      offset += pages.length;

      if (pages.length === 0 || pages.length < batchSize) return;
    }
  }
}

@Injectable()
export class KnowledgeEmbeddingRunner implements JobRunner<KnowledgeEmbeddingPayload> {
  constructor(private readonly index: KnowledgeEmbeddingIndexService) {}

  async run({ clientId, nodeId, title, content }: KnowledgeEmbeddingPayload): Promise<void> {
    await this.index.reindexPage(clientId, nodeId, title, content);
  }
}

/** Prepares a knowledge page for the search by meaning. */
export const knowledgeEmbeddingJob = defineJob<KnowledgeEmbeddingPayload>({
  name: 'knowledge-embedding',
  queue: 'knowledge',
  schedule: { every: '1h', setting: 'KNOWLEDGE_EMBEDDINGS_REINDEX_INTERVAL_MS', zeroDisables: true },
  find: KnowledgeEmbeddingFinder,
  run: KnowledgeEmbeddingRunner,
  id: ({ clientId, nodeId }) => ['knowledge:page', clientId, nodeId],
  timeout: '30m',
  visible: ['clientId', 'nodeId'],
});
