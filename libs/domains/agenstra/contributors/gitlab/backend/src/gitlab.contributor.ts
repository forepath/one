import { defineAgenstraContributor, deploymentPipeline } from '@forepath/agenstra/backend/util-contributor-host';

import { GITLAB_KEY, GITLAB_NAME } from './constants/gitlab.constants';
import { GitLabPipeline } from './contributions/gitlab.pipeline';

export default defineAgenstraContributor({
  key: GITLAB_KEY,
  family: 'provider',
  displayName: GITLAB_NAME,
  apiVersion: 1,
  contributes: [deploymentPipeline(new GitLabPipeline())],
});
