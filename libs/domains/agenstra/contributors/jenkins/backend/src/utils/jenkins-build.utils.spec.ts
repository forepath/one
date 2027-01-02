import { isMultiBranch, mapJenkinsBuildStatus, toRunSnapshot } from './jenkins-build.utils';

describe('jenkins-build.utils', () => {
  it('maps build statuses', () => {
    expect(mapJenkinsBuildStatus({ building: true, result: null })).toEqual({
      status: 'in_progress',
      conclusion: null,
    });
    expect(mapJenkinsBuildStatus({ building: false, result: 'SUCCESS' })).toEqual({
      status: 'completed',
      conclusion: 'success',
    });
    expect(mapJenkinsBuildStatus({ building: false, result: 'FAILURE' }).conclusion).toBe('failure');
    expect(mapJenkinsBuildStatus({ building: false, result: 'UNSTABLE' }).conclusion).toBe('failure');
    expect(mapJenkinsBuildStatus({ building: false, result: 'ABORTED' }).conclusion).toBe('cancelled');
    expect(mapJenkinsBuildStatus({ building: false, result: 'NOT_BUILT' }).conclusion).toBe('skipped');
  });

  it('knows projects whose jobs are branches', () => {
    expect(isMultiBranch('org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject')).toBe(true);
    expect(isMultiBranch('hudson.model.FreeStyleProject')).toBe(false);
    expect(isMultiBranch(undefined)).toBe(false);
  });

  it('describes builds, with the branch in the id', () => {
    const build = { number: 3, result: 'SUCCESS', timestamp: 1_700_000_000_000, duration: 1_000 };

    expect(toRunSnapshot(build, 'feature%2Fx')).toMatchObject({
      providerRunId: 'feature%2Fx/3',
      name: '#3',
      ref: 'feature/x',
      completedAt: new Date(1_700_000_001_000),
    });
    expect(toRunSnapshot(build, null)).toMatchObject({ providerRunId: '3', ref: null });
    expect(() => toRunSnapshot({} as never, null)).toThrow('Jenkins: failed to load build (unexpected response)');
  });
});
