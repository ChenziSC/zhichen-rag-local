/** Stable caller-visible failure categories for knowledge retrieval. */

export type KnowledgeErrorCode =
  | 'KNOWLEDGE_INVALID_REQUEST'
  | 'KNOWLEDGE_CANCELLED'
  | 'KNOWLEDGE_SEARCH_FAILED'

/** Typed knowledge failure whose message is safe for callers. */
export class KnowledgeError extends Error {
  readonly code: KnowledgeErrorCode

  constructor(message: string, code: KnowledgeErrorCode, options?: ErrorOptions) {
    super(message, options)
    this.name = 'KnowledgeError'
    this.code = code
  }
}
