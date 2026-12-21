import { DestroyRef, Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { InventoryMutation } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Observable, pairwise, withLatestFrom } from 'rxjs';

export type InventoryMutationKind = InventoryMutation['kind'];

/** Success toast text of an inventory write. */
export function inventoryMutationSuccessMessage(kind: InventoryMutationKind): string {
  switch (kind) {
    case 'saveWarehouse':
      return $localize`:@@featureInventory-toastWarehouseSaved:Warehouse saved.`;
    case 'deleteWarehouse':
      return $localize`:@@featureInventory-toastWarehouseDeleted:Warehouse deleted.`;
    case 'saveCompartment':
      return $localize`:@@featureInventory-toastCompartmentSaved:Compartment saved.`;
    case 'deleteCompartment':
      return $localize`:@@featureInventory-toastCompartmentDeleted:Compartment deleted.`;
    case 'saveArticle':
      return $localize`:@@featureInventory-toastArticleSaved:Article saved.`;
    case 'deleteArticle':
      return $localize`:@@featureInventory-toastArticleDeleted:Article deleted.`;
    case 'createPlacement':
      return $localize`:@@featureInventory-toastLocationAdded:Location added.`;
    case 'deletePlacement':
      return $localize`:@@featureInventory-toastLocationRemoved:Location removed.`;
    case 'putaway':
      return $localize`:@@featureInventory-toastPutaway:Stock put away.`;
    case 'transfer':
      return $localize`:@@featureInventory-toastTransfer:Stock transferred.`;
    case 'withdraw':
      return $localize`:@@featureInventory-toastWithdraw:Stock withdrawn.`;
    case 'acceptRequest':
      return $localize`:@@featureInventory-toastRequestAccepted:Request accepted, stock withdrawn.`;
    case 'rejectRequest':
      return $localize`:@@featureInventory-toastRequestRejected:Request rejected.`;
    case 'lend':
      return $localize`:@@featureInventory-toastLent:Lending recorded.`;
    case 'returnLending':
      return $localize`:@@featureInventory-toastReturned:Return recorded.`;
  }
}

/**
 * Success toast of an inventory write started from a modal: when the store mutation that started while `open()` was
 * true ends without an error, the text of `kind()` (the write this component started last) is toasted. Errors are not
 * toasted: they stay inline in the modal, which stays open.
 */
export function watchInventoryModalSuccess(options: {
  loading$: Observable<boolean>;
  error$: Observable<string | null | undefined>;
  open: Signal<boolean>;
  kind: () => InventoryMutationKind | null;
  notify: NotifyService;
  destroyRef: DestroyRef;
}): void {
  let startedOpen = false;

  options.loading$
    .pipe(pairwise(), withLatestFrom(options.error$), takeUntilDestroyed(options.destroyRef))
    .subscribe(([[wasLoading, loading], error]) => {
      if (!wasLoading && loading) {
        startedOpen = options.open();
      } else if (wasLoading && !loading) {
        const kind = options.kind();

        if (startedOpen && !error && kind) options.notify.success(inventoryMutationSuccessMessage(kind));

        startedOpen = false;
      }
    });
}
