import { defineAgenstraContributor, deploymentPipeline } from '@forepath/agenstra/backend/util-contributor-host';

import { JENKINS_KEY, JENKINS_NAME } from './constants/jenkins.constants';
import { JenkinsPipeline } from './contributions/jenkins.pipeline';

export default defineAgenstraContributor({
  key: JENKINS_KEY,
  family: 'provider',
  displayName: JENKINS_NAME,
  apiVersion: 1,
  contributes: [deploymentPipeline(new JenkinsPipeline())],
});
