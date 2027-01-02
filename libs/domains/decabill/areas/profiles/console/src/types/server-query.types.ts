/** What a table with pages from the server shows. */
export interface ServerQuery {
  search?: string;
  page: number;
  pageSize: number;
}
