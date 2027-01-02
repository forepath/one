import { DOCUMENTS_PAGE_SIZE } from '../constants/documents.constants';
import type { PageWindow } from '../types/page-window.types';

/** `limit` / `offset` for a 1-based page. */
export function pageWindowOf(page?: number, pageSize?: number): PageWindow {
  const size = pageSize && pageSize > 0 ? Math.floor(pageSize) : DOCUMENTS_PAGE_SIZE;
  const current = page && page > 0 ? Math.floor(page) : 1;

  return { page: current, pageSize: size, limit: size, offset: (current - 1) * size };
}
