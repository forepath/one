/** Max characters of command output repeated in error log lines. */
const EXEC_LOG_OUTPUT_MAX_LENGTH = 500;

/** Truncates command output for log lines (output can be large and is not meant for logs). */
export function truncateForLog(text: string | undefined): string {
  const value = text ?? '';

  return value.length > EXEC_LOG_OUTPUT_MAX_LENGTH
    ? `${value.slice(0, EXEC_LOG_OUTPUT_MAX_LENGTH)}... (truncated)`
    : value;
}

/**
 * Log-safe description of an exec command: only the executable and the argument count, never the arguments
 * (they can carry file contents, tokens or keys).
 */
export function describeCommandForLog(command: string | string[]): string {
  const parts = Array.isArray(command) ? command : command.trim().split(/\s+/);
  const executable = parts[0] ?? '';

  return `${executable} (${Math.max(parts.length - 1, 0)} args)`;
}

/**
 * Parse a shell command string into an array of arguments.
 * Handles single quotes, double quotes, escaped characters, and spaces.
 * @param command - The command string to parse
 * @returns Array of parsed arguments
 * @example
 * parseShellCommand("git clone 'https://url' /app") // ['git', 'clone', 'https://url', '/app']
 * parseShellCommand('echo "hello world"') // ['echo', 'hello world']
 * parseShellCommand('ls -la /tmp\\ with\\ spaces') // ['ls', '-la', '/tmp with spaces']
 */
export function parseShellCommand(command: string): string[] {
  const args: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let i = 0;

  while (i < command.length) {
    const char = command[i];
    const nextChar = i + 1 < command.length ? command[i + 1] : null;

    if (inSingleQuote) {
      // Inside single quotes: everything is literal except the closing quote
      if (char === "'") {
        inSingleQuote = false;
      } else {
        current += char;
      }
    } else if (inDoubleQuote) {
      // Inside double quotes: backslash escapes next character
      if (char === '\\' && nextChar !== null) {
        current += nextChar;
        i++; // Skip next character as it's escaped
      } else if (char === '"') {
        inDoubleQuote = false;
      } else {
        current += char;
      }
    } else {
      // Not in quotes
      if (char === '\\' && nextChar !== null) {
        // Escaped character
        current += nextChar;
        i++; // Skip next character as it's escaped
      } else if (char === "'") {
        inSingleQuote = true;
      } else if (char === '"') {
        inDoubleQuote = true;
      } else if (/\s/.test(char)) {
        // Whitespace: end current argument
        if (current.length > 0) {
          args.push(current);
          current = '';
        }

        // Skip additional whitespace
        while (i + 1 < command.length && /\s/.test(command[i + 1])) {
          i++;
        }
      } else {
        current += char;
      }
    }

    i++;
  }

  // Add final argument if any
  if (current.length > 0) {
    args.push(current);
  }

  return args;
}
