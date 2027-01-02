/** What the lists show of a print or letter job. The output area owns the jobs. */
export interface DocumentSpoolJob {
  id: string;
  kind: string;
  status: string;
}
