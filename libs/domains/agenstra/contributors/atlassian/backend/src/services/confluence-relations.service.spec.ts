import { KnowledgeRelationTargetType } from '@forepath/agenstra/backend/util-contributor-host';

import { AtlassianTestServices, confluenceConfig } from '../testing/atlassian.testing';

describe('ConfluenceRelationsService', () => {
  let services: AtlassianTestServices;
  const linking = (id: string, target: string): { id: string; body: { view: { value: string } } } => ({
    id,
    body: { view: { value: `<p><ri:page ri:content-id="${target}" /></p>` } },
  });

  beforeEach(() => {
    services = new AtlassianTestServices();
  });

  it('finds linked pages of earlier runs through their marker', async () => {
    services.markers.findMarker.mockResolvedValue({ localKnowledgeNodeId: 'local-2' });

    await services.relations.linkReferencedPages(confluenceConfig(), [linking('1', '2')], new Map([['1', 'local-1']]));

    expect(services.knowledgeTree.importCreateRelation).toHaveBeenCalledWith({
      clientId: 'client-1',
      sourceType: 'page',
      sourceId: 'local-1',
      targetType: 'page',
      targetNodeId: 'local-2',
    });
  });

  it('creates no relation twice, to itself or to pages that were not imported', async () => {
    const local = new Map([
      ['1', 'local-1'],
      ['2', 'local-2'],
    ]);

    services.knowledgeTree.importListRelations.mockResolvedValue([
      { targetType: KnowledgeRelationTargetType.PAGE, targetNodeId: 'local-2' },
    ]);

    await services.relations.linkReferencedPages(
      confluenceConfig(),
      [linking('1', '2'), linking('1', '1'), linking('1', '3'), linking('4', '1')],
      local,
    );

    expect(services.knowledgeTree.importCreateRelation).not.toHaveBeenCalled();
  });

  it('links a page to the nearest page above it, not to folders', async () => {
    const ancestors = [
      { id: '1', type: 'page' },
      { id: 'folder', type: 'folder' },
    ];

    await services.relations.linkParentPages(
      confluenceConfig(),
      [{ id: '1' }, { id: '2', ancestors }],
      new Map([
        ['1', 'local-1'],
        ['2', 'local-2'],
      ]),
    );

    expect(services.knowledgeTree.importCreateRelation).toHaveBeenCalledTimes(1);
    expect(services.knowledgeTree.importCreateRelation).toHaveBeenCalledWith(
      expect.objectContaining({ sourceId: 'local-1', targetNodeId: 'local-2' }),
    );
  });
});
