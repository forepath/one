import { GITLAB_TEST_PIPELINE } from '../testing/gitlab.testing';

import { mapGitLabStatus, toJobSummary, toRunSnapshot } from './gitlab-run.utils';

describe('gitlab-run.utils', () => {
  it('maps pipeline statuses', () => {
    expect(mapGitLabStatus('pending')).toEqual({ status: 'queued', conclusion: null });
    expect(mapGitLabStatus('running')).toEqual({ status: 'in_progress', conclusion: null });
    expect(mapGitLabStatus('success')).toEqual({ status: 'completed', conclusion: 'success' });
    expect(mapGitLabStatus('failed')).toEqual({ status: 'completed', conclusion: 'failure' });
    expect(mapGitLabStatus('canceled')).toEqual({ status: 'completed', conclusion: 'cancelled' });
    expect(mapGitLabStatus('skipped')).toEqual({ status: 'completed', conclusion: 'skipped' });
  });

  it('describes pipelines and jobs', () => {
    expect(toRunSnapshot(GITLAB_TEST_PIPELINE)).toMatchObject({
      providerRunId: '77',
      name: 'Pipeline #7',
      startedAt: new Date('2026-01-01T00:00:00Z'),
      completedAt: null,
    });
    expect(toJobSummary({ id: 2, name: 'deploy', stage: 'production', status: 'manual' })).toMatchObject({
      id: '2',
      name: 'production: deploy',
      conclusion: 'neutral',
    });
  });
});
