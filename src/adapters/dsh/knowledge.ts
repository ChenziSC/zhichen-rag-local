/** DeepSeek Harness (Cordis) service definition for `ctx.knowledge`. @module zhichen-rag-local/dsh/knowledge */

import { Context, Service } from '@deepseek-ai/cordis'
import type { KnowledgeSearcher, KnowledgeSearchRequest, KnowledgeSearchResult } from '../../core/types.ts'

export { KnowledgeError, type KnowledgeErrorCode } from '../../core/errors.ts'
export { KnowledgeChunkId, KnowledgeDocumentId } from '../../core/types.ts'
export type {
  KnowledgeDocumentMetadata,
  KnowledgeHit,
  KnowledgeSearcher,
  KnowledgeSearchRequest,
  KnowledgeSearchResult,
} from '../../core/types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    knowledge: Knowledge
  }
}

/** Abstract read-only knowledge retrieval Cordis service. */
export abstract class Knowledge extends Service implements KnowledgeSearcher {
  constructor(ctx: Context) {
    super(ctx, 'knowledge')
  }

  /** Retrieve ranked evidence for one query. */
  abstract search(request: KnowledgeSearchRequest, signal?: AbortSignal): Promise<KnowledgeSearchResult>
}

export default Knowledge
