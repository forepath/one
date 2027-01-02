/** Router link of a contributor's page: `/addons/<id>`, or `/administration/extensions/<id>` for staff. */
export function contributorPageLink(area: 'customer' | 'admin', pageId: string): string[] {
  return area === 'admin' ? ['/administration', 'extensions', pageId] : ['/addons', pageId];
}

/** A tab on the detail page of a record. */
export function recordTabLink(
  area: 'customer' | 'admin',
  pageId: string,
  recordId: string,
  tab: string,
): { commands: string[]; queryParams: { tab: string } } {
  return { commands: [...contributorPageLink(area, pageId), recordId], queryParams: { tab } };
}
