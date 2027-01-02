import type { Type } from '@angular/core';
import { defineDecabillAreaUi, navigationUi } from '@forepath/decabill/frontend/util-contributor-host';

import { systemNavigation } from './labels/navigation.labels';
import { PLATFORM_SETTING_LABELS } from './labels/platform-settings.labels';

/** The frame of the console with its navigation. */
export default defineDecabillAreaUi({
  key: 'platform',
  displayName: () => $localize`:@@platform-name:Platform`,
  labels: { settings: PLATFORM_SETTING_LABELS },
  contributes: [navigationUi(systemNavigation)],
});

/** The application puts all pages into it. It needs `CONSOLE_FRAME_HOST` and the `ConsoleFrameParts` in `frameParts`. */
export const loadConsoleFrame = async (): Promise<Type<unknown>> =>
  (await import('./components/console-frame/console-frame.component')).ConsoleFrameComponent;
