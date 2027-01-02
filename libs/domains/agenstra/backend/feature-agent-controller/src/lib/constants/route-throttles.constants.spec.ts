import { AttachmentsController } from '../controllers/attachments.controller';
import { ClientDeploymentsController } from '../controllers/client-deployments.controller';
import { ClientProvisioningController } from '../controllers/client-provisioning.controller';
import { ClientsWorkspaceSearchController } from '../controllers/clients-workspace-search.controller';
import { ContextImportController } from '../controllers/context-import.controller';
import { KnowledgeTreeController } from '../controllers/knowledge-tree.controller';
import { OpenAiCompatibleController } from '../controllers/openai-compatible.controller';

import {
  COMPLETIONS_THROTTLE,
  CONTEXT_IMPORT_THROTTLE,
  DEPLOYMENT_TRIGGER_THROTTLE,
  PROVISIONING_THROTTLE,
  SEARCH_REINDEX_THROTTLE,
  UPLOAD_THROTTLE,
} from './route-throttles.constants';

const limitOf = (handler: unknown): number | undefined =>
  Reflect.getMetadata('THROTTLER:LIMITdefault', handler as object) as number | undefined;

describe('route throttles', () => {
  it.each([
    [ClientProvisioningController.prototype.provisionServer, PROVISIONING_THROTTLE],
    [OpenAiCompatibleController.prototype.createChatCompletion, COMPLETIONS_THROTTLE],
    [OpenAiCompatibleController.prototype.createResponse, COMPLETIONS_THROTTLE],
    [ContextImportController.prototype.testConnection, CONTEXT_IMPORT_THROTTLE],
    [ContextImportController.prototype.runConfig, CONTEXT_IMPORT_THROTTLE],
    [KnowledgeTreeController.prototype.uploadTextFiles, UPLOAD_THROTTLE],
    [AttachmentsController.prototype.uploadTicket, UPLOAD_THROTTLE],
    [AttachmentsController.prototype.uploadPage, UPLOAD_THROTTLE],
    [AttachmentsController.prototype.uploadChat, UPLOAD_THROTTLE],
    [ClientDeploymentsController.prototype.trigger, DEPLOYMENT_TRIGGER_THROTTLE],
    [ClientDeploymentsController.prototype.sync, DEPLOYMENT_TRIGGER_THROTTLE],
    [ClientsWorkspaceSearchController.prototype.reindex, SEARCH_REINDEX_THROTTLE],
  ])('applies the route throttle (%#)', (handler, throttle) => {
    expect(limitOf(handler)).toBe(throttle.default.limit);
  });

  it('keeps the expensive routes well below the global default window', () => {
    expect(PROVISIONING_THROTTLE.default.limit).toBeLessThanOrEqual(10);
    expect(PROVISIONING_THROTTLE.default.ttl).toBe(60_000);
  });
});
