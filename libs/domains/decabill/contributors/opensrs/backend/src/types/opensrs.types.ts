import type { OpsValue } from './opensrs-xml.types';

export type Attributes = Record<string, OpsValue>;

export interface OpsResult {
  code: number;
  success: boolean;
  text: string;
  attributes: Attributes;
}
