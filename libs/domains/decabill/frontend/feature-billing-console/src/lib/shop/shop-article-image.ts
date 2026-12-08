import type { ShopService } from '@forepath/decabill/frontend/data-access-billing-console';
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
