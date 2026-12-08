/** DeepSeek Harness (Cordis) adapter entrypoints for `zhichen-rag-local`. @module zhichen-rag-local/dsh */

export { Knowledge } from './knowledge.ts'
export { Config as ProviderConfig, LocalKnowledge } from './provider.ts'
export { apply as applyKnowledgeTool, Config as ToolConfig, inject as toolInject, name as toolName } from './tool.ts'
