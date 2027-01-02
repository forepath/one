import { Component, input } from '@angular/core';
import { consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import { contributorOfferUi } from '../constants/ui-contributions.constants';

import { offeredDialogUi, offeredServiceUi } from './contributor-offers.utils';

class Drafts {
  count = 1;
}

@Component({ selector: 'decabill-test-dialog', template: '' })
class TestDialogComponent {
  readonly context = input<{ name: string } | null>(null);
}

describe('offers of contributors', () => {
  it('offers services and dialogs under their name', async () => {
    const service = offeredServiceUi(consoleOffer<Drafts>('sample', 'drafts'), async () => Drafts);
    const dialog = offeredDialogUi(consoleOffer<{ name: string }>('sample', 'dialog'), async () => TestDialogComponent);

    expect([service.type, dialog.type]).toEqual([contributorOfferUi.id, contributorOfferUi.id]);
    expect([service.value.offer, dialog.value.offer]).toEqual(['offer:sample:drafts', 'offer:sample:dialog']);
    expect([await service.value.service?.(), await dialog.value.dialog?.()]).toEqual([Drafts, TestDialogComponent]);
  });
});
