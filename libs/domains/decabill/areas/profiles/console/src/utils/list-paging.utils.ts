import { PROFILE_PAGE_SIZE } from '../constants/list-paging.constants';

export interface PageWindow {
  page: number;
  pageSize: number;
  limit: number;
  offset: number;
}

/** What the server needs for a page that is counted from 1. */
export function toPageWindow(page?: number, pageSize = PROFILE_PAGE_SIZE): PageWindow {
  const size = pageSize > 0 ? Math.floor(pageSize) : PROFILE_PAGE_SIZE;
  const current = page && page > 0 ? Math.floor(page) : 1;

  return { page: current, pageSize: size, limit: size, offset: (current - 1) * size };
}
