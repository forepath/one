import { swarmSections } from './swarm-sections.utils';

describe('swarm-sections.utils', () => {
  it('splits an answer by its markers and ignores what comes before', () => {
    expect(swarmSections('warning\n@@nodes\r\na\r\nb\n@@tasks\n@@ports\nc')).toEqual({
      nodes: 'a\nb\n',
      tasks: '',
      ports: 'c\n',
    });
  });
});
