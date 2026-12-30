export type CompareSlug = 'in-house' | 'traditional-msp' | 'unmanaged-servers' | 'hyperscaler';
export type CompareRating = 'good' | 'partial' | 'weak';

export interface CompareCell {
  rating: CompareRating;
  text: string;
}

export interface ComparePage {
  slug: CompareSlug;
  /** Column heading and menu name of the alternative. */
  name: string;
  title: string;
  lead: string;
  /** Page title with the search term; the visible heading is `title`. */
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  /** What the alternative is made for. */
  focus: string;
  strengths: readonly string[];
  spirdeFits: readonly string[];
  cells: Record<CompareDimension, CompareCell>;
}

export const COMPARE_DIMENSIONS = [
  'effort',
  'start',
  'price',
  'updates',
  'monitoring',
  'place',
  'visibility',
  'special',
] as const;

export type CompareDimension = (typeof COMPARE_DIMENSIONS)[number];
