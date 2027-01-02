import { KnowledgeTreeController } from '../../controllers/knowledge-tree.controller';
import { KnowledgeNodeEmbeddingEntity } from '../../entities/knowledge-node-embedding.entity';
import { KnowledgeNodeEntity } from '../../entities/knowledge-node.entity';
import { KnowledgePageActivityEntity } from '../../entities/knowledge-page-activity.entity';
import { KnowledgeRelationEntity } from '../../entities/knowledge-relation.entity';
import { KnowledgeBoardGateway } from '../../gateways/knowledge-board.gateway';
import { KnowledgeEmbeddingIndexService } from '../../services/embeddings/knowledge-embedding-index.service';
import { LocalEmbeddingProvider } from '../../services/embeddings/local-embedding.provider';
import { KnowledgeBoardRealtimeService } from '../../services/knowledge-board-realtime.service';
import { KnowledgeTreeService } from '../../services/knowledge-tree.service';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `knowledge` adds to the module. */
export const KNOWLEDGE_PARTS: ModuleParts = {
  entities: [KnowledgeNodeEntity, KnowledgeNodeEmbeddingEntity, KnowledgePageActivityEntity, KnowledgeRelationEntity],
  controllers: [KnowledgeTreeController],
  providers: [
    KnowledgeTreeService,
    KnowledgeEmbeddingIndexService,
    LocalEmbeddingProvider,
    KnowledgeBoardRealtimeService,
    KnowledgeBoardGateway,
  ],
  exports: [KnowledgeTreeService, KnowledgeEmbeddingIndexService],
};
