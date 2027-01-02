import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { ScriptChildAddonsApi } from '../types/script-child-addons.types';
import type { ScriptUsageApi } from '../types/script-usage.types';

/** What the application answers for the area. */
export const SCRIPT_USAGE = areaToken<ScriptUsageApi>('scripts', 'usage');
export const SCRIPT_CHILD_ADDONS = areaToken<ScriptChildAddonsApi>('scripts', 'child-addons');
