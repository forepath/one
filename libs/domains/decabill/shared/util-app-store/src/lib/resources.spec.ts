import {
  applyLimits,
  effectiveLimits,
  limitOverrides,
  limitsProblem,
  parseComposeSize,
  suggestedLimits,
  suggestionProblems,
} from './resources';

const MIB = 1024 * 1024;
const COMPOSE = `services:
  web:
    image: nginx:1
    deploy:
      resources:
        limits: { cpus: '1.5', memory: 512M, pids: 200 }
        reservations: { memory: 64M }
  init:
    image: busybox:1
`;

describe('resource limits', () => {
  const suggestions = suggestedLimits(COMPOSE);

  it('reads the suggestions of a template', () => {
    expect(suggestions).toEqual([
      { service: 'web', cpus: 1.5, memoryBytes: 512 * MIB, pids: 200 },
      { service: 'init', cpus: null, memoryBytes: null, pids: null },
    ]);
    expect([parseComposeSize('1.5gb'), parseComposeSize(1024), parseComposeSize('lots')]).toEqual([
      1536 * MIB,
      1024,
      null,
    ]);
  });

  it('stores only what differs from the suggestions', () => {
    const web = { cpus: 1.5, memoryBytes: 512 * MIB, pids: 200 };

    expect(limitOverrides(suggestions, { web })).toEqual({});
    expect(limitOverrides(suggestions, { web: { ...web, memoryBytes: null }, other: web })).toEqual({
      web: { ...web, memoryBytes: null },
    });
  });

  it('applies suggestions, overrides, or nothing for older installations', () => {
    const own = { cpus: 2, memoryBytes: null, pids: null };

    expect(effectiveLimits(suggestions, {})).toEqual(suggestions);
    expect(effectiveLimits(suggestions, { web: own })[0]).toEqual({ service: 'web', ...own });
    expect(effectiveLimits(suggestions, undefined)[0]).toEqual({
      service: 'web',
      cpus: null,
      memoryBytes: null,
      pids: null,
    });
  });

  it('writes limits without touching other deploy settings', () => {
    const service: Record<string, unknown> = {
      deploy: { resources: { limits: { cpus: '1' }, reservations: { memory: '64M' } } },
    };

    applyLimits(service, { cpus: null, memoryBytes: 2048 * MIB, pids: 50 });
    expect(service).toEqual({
      deploy: { resources: { limits: { memory: '2G', pids: 50 }, reservations: { memory: '64M' } } },
    });

    const plain: Record<string, unknown> = { deploy: { resources: { limits: { cpus: '1' } } } };

    applyLimits(plain, { cpus: null, memoryBytes: null, pids: null });
    expect(plain).toEqual({});
  });

  it('names unusable limits', () => {
    expect(limitsProblem({ cpus: 0, memoryBytes: null, pids: null })).toContain('CPU');
    expect(limitsProblem({ cpus: null, memoryBytes: MIB, pids: null })).toContain('memory');
    expect(limitsProblem({ cpus: null, memoryBytes: null, pids: 1.5 })).toContain('process');
    expect(suggestionProblems({ deploy: { resources: { limits: { memory: 'much', cpus: '4000' } } } })).toHaveLength(2);
    expect(suggestionProblems({ image: 'x' })).toEqual([]);
  });
});
