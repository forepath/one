import type { ConsoleMode } from '../types/console-mode.types';

/** Home page of each console mode (logo, mode switch, `/` for the highest mode). */
export const CONSOLE_MODE_HOME: Record<ConsoleMode, string[]> = {
  user: ['/dashboard'],
  admin: ['/administration/overview'],
};
