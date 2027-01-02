import { contextImport, defineAgenstraContributor } from '@forepath/agenstra/backend/util-contributor-host';

import { AtlassianAuthClient } from './clients/atlassian-auth.client';
import { ConfluenceClient } from './clients/confluence.client';
import { JiraClient } from './clients/jira.client';
import { ATLASSIAN_KEY, ATLASSIAN_NAME } from './constants/atlassian.constants';
import { ATLASSIAN_SETTINGS } from './constants/atlassian.settings';
import { AtlassianImport } from './contributions/atlassian.import';
import { ConfluenceImportService } from './services/confluence-import.service';
import { ConfluenceRelationsService } from './services/confluence-relations.service';
import { JiraImportService } from './services/jira-import.service';

export default defineAgenstraContributor({
  key: ATLASSIAN_KEY,
  family: 'provider',
  displayName: ATLASSIAN_NAME,
  apiVersion: 1,
  settings: ATLASSIAN_SETTINGS,
  providers: [
    AtlassianAuthClient,
    JiraClient,
    ConfluenceClient,
    ConfluenceRelationsService,
    JiraImportService,
    ConfluenceImportService,
  ],
  contributes: [contextImport(AtlassianImport)],
});
