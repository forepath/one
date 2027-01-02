// Pages of installed packages, for the servers of consoles. A separate entry, because other servers do not need the
// check of signatures.
export {
  ConsoleParts,
  type ConsolePartsLogger,
  type ConsolePartsOptions,
  registerConsoleParts,
  type ServedConsolePart,
} from './lib/console-parts';
