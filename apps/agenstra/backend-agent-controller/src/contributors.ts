import atlassian from '@agenstra/atlassian';
import github from '@agenstra/github';
import gitlab from '@agenstra/gitlab';
import jenkins from '@agenstra/jenkins';
import opencode from '@agenstra/opencode-controller';
import aws from '@forepath/aws';
import azure from '@forepath/azure';
import dataforest from '@forepath/dataforest';
import digitalOcean from '@forepath/digital-ocean';
import hetzner from '@forepath/hetzner';
import linode from '@forepath/linode';
import type { Registration } from '@forepath/shared/backend/util-contributors';
import vultr from '@forepath/vultr';

/** Contributors that are part of the agent controller. Others are installed as packages. */
export const CONTRIBUTORS: readonly Registration[] = [
  hetzner,
  digitalOcean,
  vultr,
  linode,
  aws,
  azure,
  dataforest,
  github,
  gitlab,
  jenkins,
  atlassian,
  opencode,
];
