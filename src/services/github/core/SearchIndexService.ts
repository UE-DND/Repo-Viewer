export {
  searchIndex,
  getSearchIndexManifest,
  isSearchIndexEnabled,
  ensureSearchIndexReady,
  getIndexedBranches,
  prefetchSearchIndexForBranch,
  invalidateSearchIndexCache,
  refreshSearchIndex,
  SearchIndexError,
  SearchIndexErrorCode,
  createSearchIndexError
} from './searchIndex';

export type {
  SearchIndexErrorDetails,
  SearchIndexResultItem,
  SearchIndexSearchOptions
} from './searchIndex';

