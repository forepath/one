import type { SearchIndexSource, SearchSourcesApi } from '@forepath/search-index-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { customerIndexSources } from '../contributions/customers.search';
import { employeeIndexSources } from '../contributions/employees.search';

/** Fills the search index with customers and employees. Suppliers are searched in the database. */
@Injectable()
export class ProfilesSearchRepository implements SearchSourcesApi {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  listSources(): readonly SearchIndexSource[] {
    return [...customerIndexSources(this.dataSource), ...employeeIndexSources(this.dataSource)];
  }
}
