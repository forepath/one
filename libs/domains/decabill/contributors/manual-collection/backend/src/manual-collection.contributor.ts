import { collectionProvider, defineDecabillContributor } from '@forepath/decabill/backend/util-contributor-host';

import { ManualCollection } from './contributions/manual.collection';

export default defineDecabillContributor({
  key: 'manual-collection',
  family: 'provider',
  displayName: 'Manual collection',
  apiVersion: 1,
  contributes: [collectionProvider(ManualCollection)],
});
