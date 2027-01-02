export function hasMarker(stdout: string | undefined, marker: string): boolean {
  return (stdout ?? '').split('\n').some((line) => line.trim() === marker);
}
