/** File name segment: only safe characters (keys never carry path separators or traversal). */
export function safeStorageSegment(value: string): string {
  return (
    value
      .replace(/[^A-Za-z0-9._-]/g, '_')
      .replace(/^\.+/, '_')
      .slice(0, 120) || '_'
  );
}

/** `customer/dunning/{userId}/{invoiceId}/{noticeNumber}.pdf` */
export function buildDunningNoticeStorageKey(notice: { userId: string; invoiceId: string; number: string }): string {
  return `${safeStorageSegment(notice.userId)}/${safeStorageSegment(notice.invoiceId)}/${safeStorageSegment(notice.number)}.pdf`;
}

/** `customer/collections/{userId}/{caseNumber}.pdf|.json` */
export function buildCollectionCaseStorageKey(
  collectionCase: { userId: string; number: string },
  extension: 'pdf' | 'json',
): string {
  return `${safeStorageSegment(collectionCase.userId)}/${safeStorageSegment(collectionCase.number)}.${extension}`;
}
