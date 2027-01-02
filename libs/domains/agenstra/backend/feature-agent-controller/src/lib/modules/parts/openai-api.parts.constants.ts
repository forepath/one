import { OpenAiCompatibleController } from '../../controllers/openai-compatible.controller';
import { OpenAiClientToolTurnsService } from '../../services/openai-client-tool-turns.service';
import { OpenAiCompatibleService } from '../../services/openai-compatible.service';
import { OpenAiTurnRelayStore } from '../../services/openai-turn-relay.store';
import type { ModuleParts } from '../../types/module-parts.types';

/** What the area `openai-api` adds to the module. */
export const OPENAI_API_PARTS: ModuleParts = {
  controllers: [OpenAiCompatibleController],
  providers: [OpenAiCompatibleService, OpenAiClientToolTurnsService, OpenAiTurnRelayStore],
};
