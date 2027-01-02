import { GITHUB_TEST_RUN } from '../testing/github.testing';

import { mapGitHubConclusion, mapGitHubStatus, queuedSnapshot, toJobSummary, toRunSnapshot } from './github-run.utils';

describe('github-run.utils', () => {
  it('maps statuses and conclusions', () => {
    expect(mapGitHubStatus('queued')).toBe('queued');
    expect(mapGitHubStatus('waiting')).toBe('queued');
    expect(mapGitHubStatus('in_progress')).toBe('in_progress');
    expect(mapGitHubStatus('completed')).toBe('completed');
    expect(mapGitHubConclusion('timed_out')).toBe('timed_out');
    expect(mapGitHubConclusion('action_required')).toBe('failure');
    expect(mapGitHubConclusion(null)).toBeNull();
  });

  it('describes runs, with an end only when they have one', () => {
    expect(toRunSnapshot(GITHUB_TEST_RUN)).toMatchObject({ providerRunId: '99', name: 'Deploy prod', ref: 'main' });
    expect(toRunSnapshot({ ...GITHUB_TEST_RUN, status: 'in_progress' })).toMatchObject({
      status: 'in_progress',
      conclusion: null,
      completedAt: null,
    });
    expect(queuedSnapshot('main', null, null)).toMatchObject({ providerRunId: null, status: 'queued', ref: 'main' });
  });

  it('describes jobs', () => {
    expect(toJobSummary({ id: 5, name: 'build', status: 'completed', conclusion: 'skipped' })).toEqual({
      id: '5',
      name: 'build',
      status: 'completed',
      conclusion: 'skipped',
      startedAt: null,
      completedAt: null,
      url: null,
    });
  });
});
