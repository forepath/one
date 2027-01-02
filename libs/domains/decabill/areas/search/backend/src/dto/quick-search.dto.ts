import type { QuickSearchRecord, QuickSearchRecordArea, QuickSearchResponse } from '@decabill/search-api';

/** The few fields that a hit shows. */
export class QuickSearchHitDto implements QuickSearchRecord {
  type!: string;
  area!: QuickSearchRecordArea;
  id!: string;
  title!: string;
  subtitle!: string | null;
  number!: string | null;
  parentId!: string | null;
  itemId!: string | null;
  swarmId!: string | null;
  section!: 'detail' | 'open' | 'history' | null;
}

export class QuickSearchResponseDto implements QuickSearchResponse {
  items!: QuickSearchHitDto[];
}
