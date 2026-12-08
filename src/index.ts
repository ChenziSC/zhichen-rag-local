/**
 * Harness-agnostic local RAG engine (SQLite FTS5 BM25, BGE-M3 Dense, USearch HNSW, Hybrid, Reranker).
 * @module zhichen-rag-local
 */

export {
  analyzerIcuVersion,
  analyzeBm25,
  analyzeBm25Query,
  analyzeEnglishV1,
  analyzeMixedZhEnV1,
  analyzeMixedZhEnV2,
  analyzeMixedZhEnV2Query,
  DEFAULT_BM25_ANALYZER,
  ENGLISH_ANALYZER,
  MIXED_ZH_EN_V1_ANALYZER,
  MIXED_ZH_EN_V2_ANALYZER,
  type Bm25Match,
  type KnowledgeBm25Analyzer,
} from './core/bm25.ts'
export {
  DEFAULT_CHUNKING_STRATEGY,
  type ChunkingOptions,
  type ChunkingStrategy,
  type ChunkRecord,
} from './core/chunker.ts'
export {
  DEFAULT_ADAPTIVE_RERANK_MIN_SCORE_GAP_RATIO,
  DEFAULT_ADJACENT_CHUNK_COUNT,
  DEFAULT_ALLOWED_DENSE_INDEXES,
  DEFAULT_ALLOWED_RETRIEVAL,
  DEFAULT_CANDIDATE_COUNT,
  DEFAULT_DENSE_INDEX,
  DEFAULT_RERANK,
  DEFAULT_RERANKER_CANDIDATE_COUNT,
  DEFAULT_RETRIEVAL,
  resolveConfig,
  type LocalKnowledgeConfig,
  type LocalKnowledgeDenseIndex,
  type LocalKnowledgeRerank,
  type LocalKnowledgeRetrieval,
  type ResolvedConfig,
  type ResolvedLocalKnowledgeRetrieval,
} from './core/config.ts'
export { LocalKnowledgeEngine } from './core/engine.ts'
export { KnowledgeError, type KnowledgeErrorCode } from './core/errors.ts'
export { buildKnowledgeIndex } from './core/index-builder.ts'
export {
  loadDenseVectors,
  loadKnowledgeIndex,
  verifyKnowledgeIndex,
  type DenseIndexManifest,
  type KnowledgeIndexManifest,
  type LoadedKnowledgeIndex,
  type LoadKnowledgeIndexOptions,
  type PayloadManifest,
} from './core/index-format.ts'
export { prepareLocalModels, type PrepareLocalModelsOptions, type PreparedLocalModels } from './core/prepare.ts'
export {
  BGE_M3_MODEL_ID,
  BGE_M3_REVISION,
  loadBgeChunkTokenizer,
  type ChunkTokenizer,
} from './core/tokenizer.ts'
export {
  KnowledgeChunkId,
  KnowledgeDocumentId,
  type Branded,
  type KnowledgeDocumentMetadata,
  type KnowledgeHit,
  type KnowledgeSearcher,
  type KnowledgeSearchRequest,
  type KnowledgeSearchResult,
} from './core/types.ts'
export type {
  BuildBm25IndexOptions,
  BuildDenseIndexOptions,
  BuildKnowledgeIndexOptions,
  DenseIndexBuildPlan,
  DenseIndexMode,
  DenseIndexRequest,
  DenseVectorBuildStats,
  KnowledgeIndexBuildStats,
} from './core/build/types.ts'
export {
  buildKnowledgeSearchPrompt,
  collectKnowledgeResult,
  DEFAULT_TOOL_HIT_MAX_CHARS,
  DEFAULT_TOOL_MAX_RESULTS,
  DEFAULT_TOOL_MAX_SEARCHES_PER_TURN,
  DEFAULT_TOOL_OUTPUT_MAX_CHARS,
  DEFAULT_TOOL_QUERY_MAX_CHARS,
  DEFAULT_TOOL_TIMEOUT_MS,
  DEFAULT_TOOL_TURN_OUTPUT_MAX_CHARS,
  KNOWLEDGE_SEARCH_RESULT_SCHEMA,
  KNOWLEDGE_SEARCH_TOOL_PARAMETERS,
  MAX_TOOL_SEARCHES_PER_TURN,
  MINIMUM_TOOL_OUTPUT_MAX_CHARS,
  renderKnowledgeResult,
  resolveKnowledgeToolConfig,
  type KnowledgeEvidence,
  type KnowledgeToolConfig,
  type KnowledgeToolResult,
  type ResolvedKnowledgeToolConfig,
} from './tool/search.ts'
