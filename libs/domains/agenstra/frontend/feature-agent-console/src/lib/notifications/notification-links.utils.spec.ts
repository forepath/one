import { toEnvironment, toLink, toWorkspace, toWorkspacePage } from './notification-links.utils';

const event = (params: Record<string, string>) => ({ params }) as never;

describe('links of notices', () => {
  it('open the workspace, or the list without one', () => {
    expect(toWorkspace(event({ clientId: 'c-1' })).commands).toEqual(['/clients', 'c-1']);
    expect(toWorkspace(event({})).commands).toEqual(['/clients']);
  });

  it('open a page of the workspace', () => {
    expect(toWorkspacePage('tasks')(event({ clientId: 'c-1' })).commands).toEqual(['/tasks', 'c-1']);
    expect(toWorkspacePage('tasks')(event({})).commands).toEqual(['/tasks']);
  });

  it('open the chat of an environment, or its workspace', () => {
    const ids = { clientId: 'c-1', agentId: 'a-1', sourceAgentId: 'a-2' };

    expect(toEnvironment()(event(ids)).commands).toEqual(['/clients', 'c-1', 'agents', 'a-1']);
    expect(toEnvironment('sourceAgentId')(event(ids)).commands).toEqual(['/clients', 'c-1', 'agents', 'a-2']);
    expect(toEnvironment()(event({ clientId: 'c-1' })).commands).toEqual(['/clients', 'c-1']);
    expect(toEnvironment()(event({ agentId: 'a-1' })).commands).toEqual(['/clients']);
  });

  it('keep the parameters of the page', () => {
    expect(toLink(['/tickets'], { openTicketId: 't-1' })).toEqual({
      commands: ['/tickets'],
      queryParams: { openTicketId: 't-1' },
    });
  });
});
