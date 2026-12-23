import {
  hostPreparationScript,
  logTail,
  networksExistScript,
  parseListeningPorts,
  parseProjectStatus,
  updateStepScript,
} from './app-store-host.utils';

describe('application store host scripts', () => {
  it('parses listening ports', () => {
    const ports = parseListeningPorts('tcp 0.0.0.0:443\ntcp [::]:80\nudp 127.0.0.53%lo:53\ngarbage\n');

    expect([...ports].sort()).toEqual(['tcp:443', 'tcp:80', 'udp:53']);
  });

  it('counts project containers (array and line formats, one-offs ignored)', () => {
    const lines = [
      JSON.stringify({ Service: 'web', State: 'running', Health: 'healthy' }),
      JSON.stringify({ Service: 'db', State: 'running', Health: 'starting' }),
      JSON.stringify({ State: 'exited' }),
    ].join('\n');

    expect(parseProjectStatus(lines)).toEqual({ total: 2, running: 2, unhealthy: 0, starting: 1 });
    expect(parseProjectStatus(JSON.stringify([{ Service: 'web', State: 'exited', Health: '' }]))).toEqual({
      total: 1,
      running: 0,
      unhealthy: 0,
      starting: 0,
    });
  });

  it('quotes everything a template provides', () => {
    const script = updateStepScript('as-shop', '/opt/compose/as-shop', 'web', ['sh', '-c', "echo '$(reboot)'"]);

    expect(script).toContain(`exec -T 'web' 'sh' '-c' 'echo '\\''$(reboot)'\\'''`);
    expect(networksExistScript(['net;reboot'])).toContain(`docker network inspect 'net;reboot'`);
  });

  it('has fixed host preparations and sanitized logs', () => {
    expect(hostPreparationScript('vm-max-map-count')).toContain('vm.max_map_count=262144');
    expect(hostPreparationScript('gvisor').length).toBeGreaterThan(100);
    expect(logTail('\x1b[31mred\x1b[0m\n\n  line  \n', 100)).toBe('red\n  line');
  });
});
