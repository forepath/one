/** How a new server is set up: a stack of this installation, a script, or nothing but the operating system. */
export type ServerSetupOption =
  | { type: 'integrated'; service: string }
  | { type: 'custom'; scriptId: string }
  | { type: 'none' };
