import type { SearchIndexSource, SearchSourcesApi } from '@forepath/search-index-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { documentIndexSources } from '../contributions/documents.search';

/** Fills the search index with documents, templates and building blocks. */
@Injectable()
export class DocumentsIndexRepository implements SearchSourcesApi {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  listSources(): readonly SearchIndexSource[] {
    return documentIndexSources(this.dataSource);
  }
}
