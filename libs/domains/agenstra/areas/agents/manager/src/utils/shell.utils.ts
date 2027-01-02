/** One argument for a shell, whatever it contains. */
export function escapeForShell(text: string): string {
  return `'${text.replace(/'/g, "'\\''")}'`;
}
