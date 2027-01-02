import { gatewayStatesScript, ingressImage, parseGatewayStates } from './app-store-swarm-gateway.utils';

const ID = '00000000-0000-4000-8000-000000000001';

describe('gateways of a swarm on a server', () => {
  it('use the image of the shared ingress', () => {
    expect(ingressImage('services:\n  traefik:\n    image: traefik:v3\n')).toBe('traefik:v3');
    expect(ingressImage('services: {}\n')).toBeNull();
    expect(ingressImage(null)).toBeNull();
  });

  it('are asked for by their swarm', () => {
    expect(gatewayStatesScript(ID)).toContain('docker ps -aq --no-trunc --filter');
  });

  it('tell their state, with the reason when they do not run', () => {
    const states = parseGatewayStates(`${ID}|running|"old error"\nother|running|""\n`);

    expect(states).toEqual(new Map([[ID, 'running']]));
    expect(parseGatewayStates(`${ID}|exited|"no manager | answers"`).get(ID)).toBe('exited: no manager | answers');
  });
});
