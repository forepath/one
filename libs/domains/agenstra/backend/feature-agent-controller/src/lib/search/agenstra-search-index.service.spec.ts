import { ClientEntity } from '@forepath/identity/backend';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { AtlassianSiteConnectionEntity } from '../entities/atlassian-site-connection.entity';
import { DeploymentConnectionEntity } from '../entities/deployment-connection.entity';
import { DeploymentRunEntity } from '../entities/deployment-run.entity';
import { DeploymentWorkflowEntity } from '../entities/deployment-workflow.entity';
import { ExternalImportConfigEntity } from '../entities/external-import-config.entity';
import { KnowledgeNodeEntity } from '../entities/knowledge-node.entity';
import { StatisticsAgentEntity } from '../entities/statistics-agent.entity';
import { StatisticsChatFilterDropEntity } from '../entities/statistics-chat-filter-drop.entity';
import { StatisticsChatFilterFlagEntity } from '../entities/statistics-chat-filter-flag.entity';
import { StatisticsChatIoEntity } from '../entities/statistics-chat-io.entity';
import { StatisticsClientEntity } from '../entities/statistics-client.entity';
import { StatisticsEgressEventEntity } from '../entities/statistics-egress-event.entity';
import { StatisticsEntityEventEntity } from '../entities/statistics-entity-event.entity';
import { StatisticsUserEntity } from '../entities/statistics-user.entity';
import { TicketEntity } from '../entities/ticket.entity';

import { AgenstraSearchIndexService } from './agenstra-search-index.service';
import { AgenstraSearchRecordsRegistry } from './agenstra-search-records.registry';
import { AGENSTRA_SEARCH_TEXT_FIELDS } from './agenstra-search.types';

describe('AgenstraSearchIndexService', () => {
  let service: AgenstraSearchIndexService;
  let contributed: AgenstraSearchRecordsRegistry;
  let index: jest.Mocked<Pick<SearchIndexApi, 'isEnabled' | 'upsert' | 'bulkUpsert' | 'delete' | 'searchIdsOrThrow'>>;

  beforeEach(async () => {
    index = {
      isEnabled: jest.fn().mockReturnValue(true),
      upsert: jest.fn().mockResolvedValue(undefined),
      bulkUpsert: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
      searchIdsOrThrow: jest.fn().mockResolvedValue({ ids: ['doc-1'], total: 1 }),
    };

    const emptyRepo = {
      find: jest.fn().mockResolvedValue([]),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgenstraSearchIndexService,
        AgenstraSearchRecordsRegistry,
        { provide: SEARCH_INDEX, useValue: index },
        { provide: getRepositoryToken(ClientEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(TicketEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(KnowledgeNodeEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsEgressEventEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(AtlassianSiteConnectionEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(DeploymentConnectionEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(DeploymentWorkflowEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(DeploymentRunEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(ExternalImportConfigEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsAgentEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsClientEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsChatIoEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsChatFilterDropEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsChatFilterFlagEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsEntityEventEntity), useValue: emptyRepo },
        { provide: getRepositoryToken(StatisticsUserEntity), useValue: emptyRepo },
      ],
    }).compile();

    service = module.get(AgenstraSearchIndexService);
    contributed = module.get(AgenstraSearchRecordsRegistry);
  });

  it('searchIds_WithoutClientScope_ReturnsEmpty', async () => {
    const result = await service.searchIds({
      entityType: 'tickets',
      query: 'hello',
      clientIds: [],
    });

    expect(result).toEqual({ ids: [], total: 0 });
    expect(index.searchIdsOrThrow).not.toHaveBeenCalled();
  });

  it('searchIds_WithClientId_AppliesClientFilter', async () => {
    const result = await service.searchIds({
      entityType: 'tickets',
      query: 'hello',
      clientIds: 'client-1',
      limit: 10,
      offset: 0,
    });

    expect(result.ids).toEqual(['doc-1']);
    expect(index.searchIdsOrThrow).toHaveBeenCalledWith('tickets', 'hello', {
      fields: AGENSTRA_SEARCH_TEXT_FIELDS,
      extraFilters: { clientId: 'client-1' },
      limit: 10,
      offset: 0,
    });
  });

  it('searchIds_WhenDisabled_ReturnsEmpty', async () => {
    index.isEnabled.mockReturnValue(false);

    const result = await service.searchIds({
      entityType: 'tickets',
      query: 'hello',
      clientIds: 'client-1',
    });

    expect(result).toEqual({ ids: [], total: 0 });
    expect(index.searchIdsOrThrow).not.toHaveBeenCalled();
  });

  it('upsert_IndexesDocumentWithEntityType', async () => {
    await service.upsert('clients', {
      id: 'c1',
      entityType: 'clients',
      clientId: 'c1',
      name: 'Acme',
    });

    expect(index.upsert).toHaveBeenCalledWith('clients', {
      id: 'c1',
      entityType: 'clients',
      clientId: 'c1',
      name: 'Acme',
    });
  });

  it('lets a failing search reach the caller', async () => {
    index.searchIdsOrThrow.mockRejectedValue(new Error('cluster down'));

    await expect(service.searchIds({ entityType: 'tickets', query: 'hello', instanceScoped: true })).rejects.toThrow(
      'cluster down',
    );
  });

  it('creates the index of environments, which only live changes fill', async () => {
    await expect(service.reindexBatch('environments', 0, 10)).resolves.toEqual({ indexed: 0, hasMore: false });
    expect(index.bulkUpsert).toHaveBeenCalledWith('environments', []);
  });

  describe('records of contributors', () => {
    const documents = [{ id: 'm1', entityType: 'acme-models', instanceScoped: true, name: 'Acme One' }];
    const listDocuments = jest.fn(async () => documents);

    beforeEach(() => contributed.register({ entityType: 'acme-models', listDocuments }));

    it('are known beside the own ones', () => {
      expect(service.listEntityTypes()).toEqual(expect.arrayContaining(['clients', 'deployment-runs', 'acme-models']));
      expect(['tickets', 'acme-models', 'other'].map((type) => service.knowsEntityType(type))).toEqual([
        true,
        true,
        false,
      ]);
    });

    it('are written in pages, in an index of their own', async () => {
      await expect(service.reindexBatch('acme-models', 5, 1)).resolves.toEqual({ indexed: 1, hasMore: true });
      await expect(service.reindexBatch('acme-models', 6, 2)).resolves.toEqual({ indexed: 1, hasMore: false });
      expect(listDocuments).toHaveBeenNthCalledWith(1, 5, 1);
      expect(index.bulkUpsert).toHaveBeenCalledWith('acme-models', documents);
    });

    it('are left out when nobody registered them', async () => {
      await expect(service.reindexBatch('other', 0, 10)).resolves.toEqual({ indexed: 0, hasMore: false });
      expect(index.bulkUpsert).not.toHaveBeenCalled();
    });
  });
});
