import { TicketStatus } from '@forepath/agenstra/backend/util-contributor-host';

import { answer, AtlassianTestServices, jiraConfig, TOKEN_CONTEXT } from '../testing/atlassian.testing';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';

jest.mock('../utils/atlassian-rest.utils', () => ({
  ...jest.requireActual('../utils/atlassian-rest.utils'),
  atlassianFetchJson: jest.fn(),
}));

const fetchMock = atlassianFetchJson as jest.Mock;

describe('JiraImportService', () => {
  let services: AtlassianTestServices;
  const run = (overrides = {}): ReturnType<AtlassianTestServices['jira']['importIssues']> =>
    services.jira.importIssues(jiraConfig(overrides), 'project = FOO', TOKEN_CONTEXT);

  beforeEach(() => {
    fetchMock.mockReset();
    services = new AtlassianTestServices();
  });

  it('maps Jira ADF descriptions to Markdown for tickets', async () => {
    const description = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Line ', marks: [{ type: 'strong' }] }] }],
    };

    fetchMock.mockResolvedValue(
      answer({ issues: [{ id: '1', key: 'FOO-1', fields: { summary: 'Hello', description } }], total: 1, startAt: 0 }),
    );

    await expect(run()).resolves.toEqual({ processedCount: 1, hasMore: false });
    expect(services.tickets.importUpsertTicket).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Hello',
        content: expect.stringMatching(/\*\*Line/),
        status: TicketStatus.DRAFT,
      }),
    );
  });

  it('uses the configured status', async () => {
    fetchMock.mockResolvedValue(
      answer({ issues: [{ id: '1', key: 'FOO-1', fields: { summary: 'Hi', description: null } }], total: 1 }),
    );

    await run({ importTargetTicketStatus: TicketStatus.TODO });

    expect(services.tickets.importUpsertTicket).toHaveBeenCalledWith(
      expect.objectContaining({ status: TicketStatus.TODO }),
    );
  });

  it('imports parents before their children', async () => {
    services.tickets.importUpsertTicket.mockImplementation(async ({ title }) => ({ id: `ticket-${title}` }));
    fetchMock.mockResolvedValue(
      answer({
        issues: [
          { id: '2', key: 'FOO-2', fields: { summary: 'Child', parent: { key: 'FOO-1' } } },
          { id: '1', key: 'FOO-1', fields: { summary: 'Parent' } },
        ],
        total: 2,
      }),
    );

    await expect(run({ agenstraParentTicketId: 'root' })).resolves.toEqual({ processedCount: 2, hasMore: false });
    expect(services.tickets.importUpsertTicket.mock.calls.map(([input]) => [input.title, input.parentId])).toEqual([
      ['Parent', 'root'],
      ['Child', 'ticket-Parent'],
    ]);
  });

  it('leaves out unchanged issues and issues whose ticket was deleted', async () => {
    services.rememberMarkers();
    fetchMock.mockResolvedValue(answer({ issues: [{ id: '1', key: 'FOO-1', fields: { summary: 'Hi' } }], total: 1 }));
    await run();
    await expect(run()).resolves.toEqual({ processedCount: 0, hasMore: false });

    services.markers.findMarker.mockResolvedValue({ localTicketId: null, contentHash: 'old' });
    await expect(run()).resolves.toEqual({ processedCount: 0, hasMore: false });
    expect(services.tickets.importUpsertTicket).toHaveBeenCalledTimes(1);
  });

  it('reads the board when one is configured', async () => {
    fetchMock.mockResolvedValue(answer({ issues: [], total: 0 }));

    await run({ jiraBoardId: 7 });

    expect(fetchMock.mock.calls[0][0]).toContain('/rest/agile/1.0/board/7/issue?');
  });

  it('returns why the issues could not be read', async () => {
    fetchMock.mockResolvedValue(answer(null, 400));

    await expect(run()).resolves.toEqual({
      processedCount: 0,
      hasMore: false,
      errorMessage: 'Jira search HTTP 400',
    });
  });
});
