import { answer, AtlassianTestServices, confluenceConfig, TOKEN_CONTEXT } from '../testing/atlassian.testing';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';

jest.mock('../utils/atlassian-rest.utils', () => ({
  ...jest.requireActual('../utils/atlassian-rest.utils'),
  atlassianFetchJson: jest.fn(),
}));

const fetchMock = atlassianFetchJson as jest.Mock;

describe('ConfluenceImportService', () => {
  let services: AtlassianTestServices;
  const run = (overrides = {}, budget = 5): ReturnType<AtlassianTestServices['confluence']['importPages']> =>
    services.confluence.importPages(confluenceConfig(overrides), 'type = page', TOKEN_CONTEXT, budget);
  const page = (id: string, title: string, html: string, ancestors: object[] = []): object => ({
    id,
    title,
    ancestors,
    body: { view: { value: html } },
  });

  beforeEach(() => {
    fetchMock.mockReset();
    services = new AtlassianTestServices();
  });

  it('places pages flat and links structural parent to child via relations', async () => {
    const space = { id: 'space', type: 'page', title: 'Space' };

    services.rememberMarkers();
    fetchMock.mockResolvedValue(
      answer({
        results: [
          page('parent', 'Parent', '<p>P</p>', [space]),
          page('child', 'Child', '<p>Child <em>body</em></p>', [
            { id: 'parent', type: 'page', title: 'Parent' },
            space,
          ]),
        ],
        _links: {},
      }),
    );

    await expect(run({ agenstraParentFolderId: 'import-root' })).resolves.toEqual({
      processedCount: 2,
      hasMore: false,
    });
    expect(services.knowledgeTree.importUpsertKnowledgePage).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Parent', parentFolderId: 'import-root' }),
    );
    expect(services.knowledgeTree.importUpsertKnowledgePage).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Child',
        parentFolderId: 'import-root',
        content: expect.stringMatching(/\*body\*|_body_/),
      }),
    );
    expect(services.knowledgeTree.importCreateRelation).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'client-1', sourceId: 'local-Parent', targetNodeId: 'local-Child' }),
    );
  });

  it('creates relations from internal links', async () => {
    services.rememberMarkers();
    fetchMock.mockResolvedValue(
      answer({
        results: [page('111', 'A', '<p>See <ri:page ri:content-id="222" /></p>'), page('222', 'B', '<p>Body</p>')],
        _links: {},
      }),
    );

    await run();

    expect(services.knowledgeTree.importCreateRelation).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'client-1', sourceId: 'local-A', targetNodeId: 'local-B' }),
    );
  });

  it('places a lone page without synthetic ancestor folders', async () => {
    fetchMock.mockResolvedValue(
      answer({
        results: [page('leaf', 'Only', '<p>Hi</p>', [{ id: 'space', type: 'page', title: 'Space' }])],
        _links: {},
      }),
    );

    await run();

    expect(services.knowledgeTree.importUpsertKnowledgePage).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Only', parentFolderId: null }),
    );
  });

  it('stops at the budget and says that there is more', async () => {
    fetchMock.mockResolvedValue(answer({ results: [page('1', 'A', ''), page('2', 'B', '')], _links: {} }));

    await expect(run({}, 1)).resolves.toEqual({ processedCount: 1, hasMore: true });
  });

  it('only imports pages below the configured root page', async () => {
    fetchMock.mockResolvedValue(
      answer({ results: [page('1', 'In', '', [{ id: '9', type: 'page' }]), page('2', 'Out', '')], _links: {} }),
    );

    await expect(run({ confluenceRootPageId: '9' })).resolves.toMatchObject({ processedCount: 1 });
  });

  it('leaves out unchanged pages and pages that were deleted here', async () => {
    services.rememberMarkers();
    fetchMock.mockResolvedValue(answer({ results: [page('1', 'A', '<p>x</p>')], _links: {} }));
    await run();
    await expect(run()).resolves.toMatchObject({ processedCount: 0 });

    services.markers.findMarker.mockResolvedValue({ localKnowledgeNodeId: null, contentHash: 'old' });
    await expect(run()).resolves.toMatchObject({ processedCount: 0 });
  });

  it('returns why the pages could not be read', async () => {
    fetchMock.mockResolvedValue(answer(null, 500));

    await expect(run()).resolves.toEqual({
      processedCount: 0,
      hasMore: false,
      errorMessage: 'Confluence search HTTP 500',
    });
  });
});
