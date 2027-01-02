const KEYWORD = { type: 'keyword' } as const;
const TEXT = { type: 'text' } as const;
/** Found by words, and as a whole. */
const TEXT_AND_KEYWORD = { type: 'text', fields: { keyword: KEYWORD } } as const;

/** Fields of the documents in all search indexes of Decabill. OpenSearch decides about other fields itself. */
export const SEARCH_INDEX_MAPPINGS = {
  properties: {
    id: KEYWORD,
    tenantId: KEYWORD,
    entityType: KEYWORD,
    userId: KEYWORD,
    projectId: KEYWORD,
    number: TEXT_AND_KEYWORD,
    invoiceNumber: TEXT_AND_KEYWORD,
    offerNumber: TEXT_AND_KEYWORD,
    customerOrderReference: TEXT_AND_KEYWORD,
    subscriptionNumber: TEXT_AND_KEYWORD,
    name: TEXT,
    title: TEXT,
    description: TEXT,
    content: TEXT,
    status: KEYWORD,
    planName: TEXT,
    userEmail: TEXT_AND_KEYWORD,
    email: TEXT_AND_KEYWORD,
    code: TEXT_AND_KEYWORD,
    key: TEXT_AND_KEYWORD,
  },
};
