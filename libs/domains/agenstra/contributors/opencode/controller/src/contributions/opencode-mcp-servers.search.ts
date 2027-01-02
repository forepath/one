import type { SearchDocument, SearchRecordsProvider } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { OPENCODE_MCP_SERVERS_SEARCH_TYPE } from '../constants/opencode-mcp-servers.constants';
import { OpencodeMcpServersRepository } from '../repositories/opencode-mcp-servers.repository';
import { toMcpServerSearchDocument } from '../utils/opencode-mcp-servers.utils';

@Injectable()
export class OpencodeMcpServersSearch implements SearchRecordsProvider {
  readonly entityType = OPENCODE_MCP_SERVERS_SEARCH_TYPE;

  constructor(private readonly repository: OpencodeMcpServersRepository) {}

  async listDocuments(offset: number, limit: number): Promise<SearchDocument[]> {
    return (await this.repository.listForIndex(offset, limit)).map((row) => toMcpServerSearchDocument(row));
  }
}
