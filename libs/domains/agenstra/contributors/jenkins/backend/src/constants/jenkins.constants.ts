export const JENKINS_KEY = 'jenkins';
export const JENKINS_NAME = 'Jenkins';

/** Single pseudo job id: Jenkins builds have one console log. */
export const JENKINS_CONSOLE_JOB_ID = 'console';

/** Start of a run id as long as the build waits in the queue. */
export const JENKINS_QUEUE_PREFIX = 'queue:';

/** Fields that are read of a build. */
export const JENKINS_BUILD_TREE =
  'number,url,building,result,timestamp,duration,displayName,fullDisplayName,actions[lastBuiltRevision[SHA1]]';
