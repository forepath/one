import {
  hostPreparationScript,
  logTail,
  networksExistScript,
  oneTimeServices,
  isPortInUse,
  parseListeningPorts,
  parseProjectStatus,
  updateStepScript,
} from './app-store-host.utils';

describe('application store host scripts', () => {
  it('parses listening ports', () => {
    const ports = parseListeningPorts('tcp 0.0.0.0:443\ntcp [::]:80\nudp 127.0.0.53%lo:53\ngarbage\n');

    expect(ports).toEqual([
      { protocol: 'tcp', port: 443, address: '' },
      { protocol: 'tcp', port: 80, address: '' },
      { protocol: 'udp', port: 53, address: '127.0.0.53' },
    ]);
  });

  it('meets listeners on the same or on every address only', () => {
    const ports = parseListeningPorts('udp 127.0.0.53%lo:53\ntcp [::]:80\ntcp [2001:db8::1]:443\n');

    expect(isPortInUse(ports, { protocol: 'udp', port: 53, address: '10.0.0.2' })).toBe(false);
    expect(isPortInUse(ports, { protocol: 'udp', port: 53, address: '127.0.0.53' })).toBe(true);
    expect(isPortInUse(ports, { protocol: 'udp', port: 53, address: '' })).toBe(true);
    expect(isPortInUse(ports, { protocol: 'tcp', port: 53, address: '' })).toBe(false);
    expect(isPortInUse(ports, { port: 80, address: '10.0.0.2' })).toBe(true);
    expect(isPortInUse(ports, { protocol: 'tcp', port: 443, address: '2001:DB8::1' })).toBe(true);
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

  it('leaves finished one-time services out, but counts failed ones and stopped regular services', () => {
    const oneTime = oneTimeServices(
      'services:\n  migrate:\n    image: a:1\n    restart: "no"\n  web:\n    image: a:1\n    restart: unless-stopped\n  db:\n    image: a:1\n',
    );
    const status = (migrate: number, web: string) =>
      parseProjectStatus(
        JSON.stringify([
          { Service: 'migrate', State: 'exited', ExitCode: migrate },
          { Service: 'web', State: web, ExitCode: 0 },
        ]),
        oneTime,
      );

    expect([...oneTime]).toEqual(['migrate']);
    expect(status(0, 'running')).toMatchObject({ total: 1, running: 1 });
    expect(status(1, 'running')).toMatchObject({ total: 2, running: 1 });
    expect(status(0, 'exited')).toMatchObject({ total: 1, running: 0 });
    expect(oneTimeServices('services: [')).toEqual(new Set());
    expect(oneTimeServices(null)).toEqual(new Set());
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
