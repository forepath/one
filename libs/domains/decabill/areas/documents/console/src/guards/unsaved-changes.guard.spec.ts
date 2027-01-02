import { documentUnsavedChangesGuard } from './unsaved-changes.guard';

describe('documentUnsavedChangesGuard', () => {
  it('delegates to the page', () => {
    const guard = documentUnsavedChangesGuard as unknown as (component: unknown) => unknown;

    expect(guard({ canDeactivate: () => false })).toBe(false);
    expect(guard(null)).toBe(true);
  });
});
