import { type DocumentBlock, DocumentBlockType } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

/** Resolved markdown of a building block reference in one language. */
export interface ResolvedBuildingBlockMarkdown {
  /** Role-mapped markdown with field ids prefixed by the block instance id. */
  markdown: string;
  versionId: string;
  version: number;
  title: string;
}

export type BuildingBlockReference = Extract<DocumentBlock, { type: typeof DocumentBlockType.BUILDING_BLOCK }>;

/** Latest published version of a building block. */
export interface LatestBuildingBlockVersion {
  versionId: string;
  version: number;
  blockId: string;
  /** Raw markdown per language (role placeholders not mapped). */
  markdown: Partial<Record<OutputLanguage, string>>;
}

/** Why a building block reference cannot be resolved in a language. */
export type BuildingBlockProblem = 'not_published' | 'missing_language';

/** Building blocks of a definition, resolved for one language (drafts follow the latest published version). */
export interface ResolvedBuildingBlocks {
  /** Mapped markdown per block instance id (undefined = not resolvable, see problems). */
  markdownFor(block: BuildingBlockReference): string | undefined;
  versionFor(block: BuildingBlockReference): LatestBuildingBlockVersion | undefined;
  problems: Array<{ blockId: string; buildingBlockId: string; problem: BuildingBlockProblem }>;
}
