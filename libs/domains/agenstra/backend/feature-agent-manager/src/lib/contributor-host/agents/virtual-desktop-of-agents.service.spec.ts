import { VirtualDesktopOfAgentsService } from './virtual-desktop-of-agents.service';

describe('VirtualDesktopOfAgentsService', () => {
  it('asks for the port of the screen', () => {
    expect(new VirtualDesktopOfAgentsService().planCreation()).toEqual({ ports: [6080] });
  });
});
