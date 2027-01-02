import { chatFilter, defineAgenstraContributor } from '@forepath/agenstra/backend/util-contributor-host';

import { MessageFiltersIncomingFilter } from './contributions/message-filters-incoming.filter';
import { MessageFiltersOutgoingFilter } from './contributions/message-filters-outgoing.filter';

export default defineAgenstraContributor({
  key: 'message-filters',
  family: 'provider',
  displayName: 'Message filters',
  apiVersion: 1,
  contributes: [chatFilter(MessageFiltersIncomingFilter), chatFilter(MessageFiltersOutgoingFilter)],
});
