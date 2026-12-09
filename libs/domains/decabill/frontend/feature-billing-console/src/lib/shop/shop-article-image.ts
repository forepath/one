import type {
  ServicePlanImageRef,
  ServicePlansService,
  ShopService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { from, switchMap, type Observable } from 'rxjs';

/** Blob → `data:` URL (the console CSP allows `data:` images, not `blob:`). */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** A shop article picture as a `data:` URL (served as an attachment blob). */
export function loadShopArticleImageDataUrl(
  shopService: ShopService,
  articleId: string,
  imageId: string,
): Observable<string> {
  return shopService.getArticleImage(articleId, imageId).pipe(switchMap((blob) => from(blobToDataUrl(blob))));
}

/**
 * A plan's catalog picture as a `data:` URL: its own picture, or (plans without own pictures) one of an included
 * article, read through the shop article pictures.
 */
export function loadServicePlanImageDataUrl(
  plansService: ServicePlansService,
  shopService: ShopService,
  planId: string,
  image: ServicePlanImageRef,
): Observable<string> {
  return image.articleId
    ? loadShopArticleImageDataUrl(shopService, image.articleId, image.id)
    : loadServicePlanOwnImageDataUrl(plansService, planId, image.id);
}

/** One of the plan's own pictures as a `data:` URL. */
export function loadServicePlanOwnImageDataUrl(
  plansService: ServicePlansService,
  planId: string,
  imageId: string,
): Observable<string> {
  return plansService.planImageContent(planId, imageId).pipe(switchMap((blob) => from(blobToDataUrl(blob))));
}
