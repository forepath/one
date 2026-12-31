import { buildDomainRegistrarMetadata } from '../shared/domain-registrar.metadata';

export const RESELLERINTERFACE_PROVIDER_ID = 'resellerinterface';
export const RESELLERINTERFACE_PROVIDER_METADATA = buildDomainRegistrarMetadata(
  RESELLERINTERFACE_PROVIDER_ID,
  'ResellerInterface',
);

/** Read when no plan names endings: every ending needs a request of its own for its rules. */
export const RESELLERINTERFACE_DEFAULT_TLDS = [
  'de',
  'com',
  'net',
  'org',
  'eu',
  'at',
  'ch',
  'info',
  'biz',
  'shop',
  'online',
  'cloud',
];

/** Endings that need data the add-on does not ask for (`tldExotic`). */
export const RESELLERINTERFACE_UNSUPPORTED_TLDS: ReadonlySet<string> = new Set(
  (
    'aero asia au com.au net.au br com.br ca cat cn com.cn dk es fi fr gr hk hr hu ie it jobs lt lv no nu nyc pl pm pro ' +
    'pt re ro ru se sg sk si tf travel us wf yt xxx'
  ).split(' '),
);
