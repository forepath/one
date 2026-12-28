import type { BaseEnvironment } from '@forepath/shared/frontend/util-configuration';

export function createSpirdeShell(options: { production: boolean; socialPreviewImageUrl: string }): BaseEnvironment {
  return {
    application: {
      production: options.production,
      productName: 'Spirde',
    },
    authentication: {
      config: {
        type: 'users',
        disableSignup: false,
        disableForceLogin2fa: false,
      },
    },
    cookieConsent: {
      enabled: true,
      domain: '.spirde.com',
      urls: {
        privacyPolicy: 'https://spirde.com/legal/privacy',
        terms: 'https://spirde.com/legal/terms',
        legalDisclosure: 'https://spirde.com/legal/disclosure',
        status: 'https://status.forepath.io',
      },
    },
    socialPreview: {
      urls: {
        image: options.socialPreviewImageUrl,
      },
    },
  };
}
