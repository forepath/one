import {
  AvailabilityFacade,
  availabilityReducer,
  checkAvailability$,
  checkAvailabilityAlternatives$,
  previewPricing$,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { provideState } from '@ngrx/store';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `servers` adds to the console: what providers can deliver and for which price. */
export function createServersParts(): ConsoleParts {
  return {
    providers: [AvailabilityFacade, provideState('availability', availabilityReducer)],
    effects: { checkAvailability$, checkAvailabilityAlternatives$, previewPricing$ },
  };
}
