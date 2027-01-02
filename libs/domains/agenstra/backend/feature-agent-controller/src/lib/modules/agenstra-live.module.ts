import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import { LiveModule } from '@forepath/shared/backend/util-live';

/** Live updates of the console. The whole installation is one scope, the read rules keep the workspaces apart. */
export const agenstraLiveModule = LiveModule.forRoot({
  applicationId: 'agenstra',
  scopeOfConnection: () => ({ scopeKey: INSTANCE_SCOPE_KEY }),
  currentScope: () => INSTANCE_SCOPE_KEY,
  runInScope: (_scopeKey, task) => task(),
});
