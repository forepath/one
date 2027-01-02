import type { ReferenceComboboxOption } from '@forepath/agenstra/frontend/ui-reference-combobox';

import type { OpencodeAgentInfoDto } from '../types/configuration.types';

/** An agent of an environment as a suggestion. Agents without a description say whether they are built in. */
export function toAgentOption(agent: OpencodeAgentInfoDto): ReferenceComboboxOption {
  return {
    value: agent.name,
    detail:
      agent.description || (agent.builtIn ? $localize`:@@opencode-commandAgentBuiltIn:Built-in agent` : undefined),
  };
}
