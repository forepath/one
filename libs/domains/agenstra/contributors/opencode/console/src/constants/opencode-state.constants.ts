import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';

import { OpencodeConfigurationService } from '../services/opencode-configuration.service';
import { OpencodeLayerFilesService } from '../services/opencode-layer-files.service';
import { ConfigurationFacade } from '../state/configuration/configuration.facade';
import { LayerFilesFacade } from '../state/layer-files/layer-files.facade';
import { SlashCommandsFacade } from '../state/slash-commands/slash-commands.facade';

/** Facades and services of this part. They exist once for the whole console. */
export const OPENCODE_STATE: ContributorState = [
  OpencodeConfigurationService,
  OpencodeLayerFilesService,
  ConfigurationFacade,
  LayerFilesFacade,
  SlashCommandsFacade,
];
