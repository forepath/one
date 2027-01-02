import { defineAgenstraContributor, deploymentPipeline } from '@forepath/agenstra/backend/util-contributor-host';

import { GITHUB_KEY, GITHUB_NAME } from './constants/github.constants';
import { GitHubPipeline } from './contributions/github.pipeline';

export default defineAgenstraContributor({
  key: GITHUB_KEY,
  family: 'provider',
  displayName: GITHUB_NAME,
  apiVersion: 1,
  contributes: [deploymentPipeline(new GitHubPipeline())],
});
