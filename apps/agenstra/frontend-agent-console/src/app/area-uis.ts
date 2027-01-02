import notificationsAreaUi from '@agenstra/notifications-console';
import type { AgenstraUi } from '@forepath/agenstra/frontend/util-contributor-host';

/** Console parts of the business areas that are libraries of their own. The others are still in the feature library. */
export const AREA_UIS: readonly AgenstraUi[] = [notificationsAreaUi];
