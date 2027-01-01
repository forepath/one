import { InjectionToken } from '@angular/core';

import type { LiveEnvironment } from './live.types';

export const LIVE_ENVIRONMENT = new InjectionToken<LiveEnvironment>('LiveEnvironment');
