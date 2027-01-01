import type { SubscriptionItemDetailResponse } from '@forepath/decabill/frontend/data-access-billing-console';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));
jest.mock('ng-apexcharts', () => {
  const { NgModule } = jest.requireActual('@angular/core');

  @NgModule({})
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

import { ServiceDetailPageComponent } from './service-detail-page.component';

describe('service title', () => {
  const facade = { renameDisplayName: jest.fn() };
  let editing: boolean;
  let draft: string;
  const page = Object.assign(Object.create(ServiceDetailPageComponent.prototype), {
    facade,
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    isAdminView: () => false,
    titleEditing: Object.assign(() => editing, { set: (value: boolean) => (editing = value) }),
    titleDraft: Object.assign(() => draft, { set: (value: string) => (draft = value) }),
  }) as ServiceDetailPageComponent;
  const detail = (displayName: string | null) =>
    ({ displayName, defaultName: 'Starter' }) as SubscriptionItemDetailResponse;

  beforeEach(() => {
    facade.renameDisplayName.mockClear();
    editing = true;
    draft = 'Shop';
  });

  it('removes the name at once and only once, although the input loses focus', () => {
    page.onTitleClear(detail('Shop'));
    page.onTitleBlur(detail('Shop'));

    expect(facade.renameDisplayName.mock.calls).toEqual([['sub-1', 'item-1', null, false]]);
    expect(editing).toBe(false);
  });

  it.each([null, 'Starter'])('saves nothing when there is no own name (%s)', (displayName) => {
    page.onTitleClear(detail(displayName));

    expect(facade.renameDisplayName).not.toHaveBeenCalled();
    expect(editing).toBe(false);
  });

  it('removes the name when the emptied input is left', () => {
    draft = ' ';
    page.onTitleBlur(detail('Shop'));

    expect(facade.renameDisplayName).toHaveBeenCalledWith('sub-1', 'item-1', null, false);
  });
});
