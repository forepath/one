import { contributorNavLinkActive } from './nav-link-active';

describe('contributorNavLinkActive', () => {
  const documents = {
    activePaths: ['/administration/documents'],
    inactivePaths: ['/administration/documents/templates', '/administration/documents/building-blocks'],
  };
  const templates = { activePaths: ['/administration/documents/templates'] };

  it('is active on the list and its detail pages', () => {
    expect(contributorNavLinkActive(documents, '/administration/documents')).toBe(true);
    expect(contributorNavLinkActive(documents, '/administration/documents?new=1')).toBe(true);
    expect(contributorNavLinkActive(documents, '/administration/documents/d1')).toBe(true);
  });

  it('leaves pages with their own item to that item', () => {
    expect(contributorNavLinkActive(documents, '/administration/documents/templates')).toBe(false);
    expect(contributorNavLinkActive(documents, '/administration/documents/templates/t1')).toBe(false);
    expect(contributorNavLinkActive(templates, '/administration/documents/templates/t1')).toBe(true);
    expect(contributorNavLinkActive(templates, '/administration/documents')).toBe(false);
  });
});
