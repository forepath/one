import type { NetworkPreset } from '../types/network-presets.types';

/** Services that have the preset, whatever its state there. */
export function presetServiceCount(preset: Pick<NetworkPreset, 'assignmentCounts'>): number {
  return Object.values(preset.assignmentCounts).reduce((sum, count) => sum + count, 0);
}
