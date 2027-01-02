import type { AlertChannelKind } from './alert-manager.types';

export interface AlertChannelForm {
  userId: string;
  kind: AlertChannelKind;
  name: string;
  email: string;
  url: string;
  enabled: boolean;
  sendResolved: boolean;
}
