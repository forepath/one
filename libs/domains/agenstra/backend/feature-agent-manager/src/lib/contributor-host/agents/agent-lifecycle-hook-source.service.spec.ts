import { AgentLifecycleHookSourceService } from './agent-lifecycle-hook-source.service';

describe('AgentLifecycleHookSourceService', () => {
  it('lists the hook of every area that is part of this library', () => {
    const hooks = ['version-control', 'virtual-desktop', 'egress', 'chat', 'files', 'graphs'].map((key) => ({ key }));
    const [versionControl, virtualDesktop, egress, chat, files, graphs] = hooks as never[];
    const source = new AgentLifecycleHookSourceService(versionControl, virtualDesktop, egress, chat, files, graphs);

    expect(source.listHooks()).toEqual(hooks);
  });
});
