import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Localized labels of the Application Store settings (declared by the backend add-on module). */
export const APP_STORE_SETTING_LABELS: Record<string, SettingLabel> = {
  BILLING_APP_STORE_REPOSITORY_URL: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_REPOSITORY_URL:Template repository`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_REPOSITORY_URL:Git repository of the official templates (https or SSH). With an SSH key configured it is cloned over SSH first, otherwise (or when SSH fails) over https.`,
  },
  BILLING_APP_STORE_REPOSITORY_REF: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_REPOSITORY_REF:Template repository branch or tag`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_REPOSITORY_REF:Branch or tag of the official templates.`,
  },
  BILLING_APP_STORE_PUBLIC_KEYS: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_PUBLIC_KEYS:Template signing keys`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_PUBLIC_KEYS:Ed25519 public keys (PEM) the index of the official templates must be signed with. Without a key the repository is not fetched.`,
  },
  BILLING_APP_STORE_REFRESH_MINUTES: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_REFRESH_MINUTES:Repository refresh (minutes)`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_REFRESH_MINUTES:How often template repositories are fetched.`,
  },
  BILLING_APP_STORE_RECONCILE_INTERVAL: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_RECONCILE_INTERVAL:Installation queue interval (ms)`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_RECONCILE_INTERVAL:How often queued installs, updates and removals are picked up when no request started them.`,
  },
  BILLING_APP_STORE_COLLECT_INTERVAL: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_COLLECT_INTERVAL:Installation status interval (ms)`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_COLLECT_INTERVAL:How often the status of installed applications is checked.`,
  },
  BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE:Installations per service`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_MAX_INSTALLATIONS_PER_SERVICE:Most applications on one service (the shared ingress included).`,
  },
  BILLING_APP_STORE_ALLOW_INSECURE_SOURCES: {
    title: $localize`:@@application-store-setting-title-BILLING_APP_STORE_ALLOW_INSECURE_SOURCES:Allow insecure repositories (development)`,
    description: $localize`:@@application-store-setting-description-BILLING_APP_STORE_ALLOW_INSECURE_SOURCES:Allows http and private-network repository URLs. Only for local development: repositories are fetched without TLS.`,
  },
};
