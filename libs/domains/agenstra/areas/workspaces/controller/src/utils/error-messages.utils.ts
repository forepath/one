/** Removes credentials from a message that leaves the application, and limits its length. */
export function redactErrorMessage(message: string): string {
  return message
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s@]+@/gi, '$1***@')
    .replace(/(bearer\s+)\S+/gi, '$1***')
    .replace(/((?:token|password|secret|api[_-]?key)\s*[=:]\s*)\S+/gi, '$1***')
    .slice(0, 300);
}
