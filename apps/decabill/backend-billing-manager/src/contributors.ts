import accountingAt from '@decabill/accounting-at';
import accountingBe from '@decabill/accounting-be';
import accountingCh from '@decabill/accounting-ch';
import accountingDe from '@decabill/accounting-de';
import accountingEs from '@decabill/accounting-es';
import accountingFr from '@decabill/accounting-fr';
import accountingGb from '@decabill/accounting-gb';
import accountingIt from '@decabill/accounting-it';
import accountingLu from '@decabill/accounting-lu';
import accountingNl from '@decabill/accounting-nl';
import agenstraController from '@decabill/agenstra-controller';
import agenstraManager from '@decabill/agenstra-manager';
import cloudflare from '@decabill/cloudflare';
import cloudflareRegistrar from '@decabill/cloudflare-registrar';
import decabillBilling from '@decabill/decabill-billing';
import deutschePost from '@decabill/deutsche-post';
import dhl from '@decabill/dhl';
import dpd from '@decabill/dpd';
import dynadot from '@decabill/dynadot';
import fedex from '@decabill/fedex';
import gls from '@decabill/gls';
import hermes from '@decabill/hermes';
import manualCollection from '@decabill/manual-collection';
import opensrs from '@decabill/opensrs';
import pingen from '@decabill/pingen';
import resellerinterface from '@decabill/resellerinterface';
import stripe from '@decabill/stripe';
import ups from '@decabill/ups';
import aws from '@forepath/aws';
import azure from '@forepath/azure';
import dataforest from '@forepath/dataforest';
import digitalOcean from '@forepath/digital-ocean';
import hetzner from '@forepath/hetzner';
import linode from '@forepath/linode';
import type { Registration } from '@forepath/shared/backend/util-contributors';
import vultr from '@forepath/vultr';

import { INCLUDED_ADDONS } from './included-addons';

/** Contributors that are part of Decabill. Others are installed as packages. Lists show them in this order. */
export const CONTRIBUTORS: readonly Registration[] = [
  hetzner,
  digitalOcean,
  vultr,
  linode,
  aws,
  azure,
  dataforest,
  cloudflare,
  opensrs,
  dynadot,
  resellerinterface,
  cloudflareRegistrar,
  stripe,
  pingen,
  manualCollection,
  accountingDe,
  accountingAt,
  accountingFr,
  accountingNl,
  accountingBe,
  accountingLu,
  accountingEs,
  accountingIt,
  accountingCh,
  accountingGb,
  dhl,
  dpd,
  gls,
  ups,
  hermes,
  fedex,
  deutschePost,
  agenstraController,
  agenstraManager,
  decabillBilling,
  ...INCLUDED_ADDONS,
];
