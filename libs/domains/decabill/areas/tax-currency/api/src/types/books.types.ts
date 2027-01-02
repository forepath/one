/** The books of the current tenant. */
export interface BooksApi {
  isEnabled(): boolean;
  /** Currency the tenant keeps its books in, as it is set. */
  functionalCurrency(): string;
}
