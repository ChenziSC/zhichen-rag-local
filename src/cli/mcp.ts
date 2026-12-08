/** Standalone MCP stdio server command for `zhichen-rag-local`. */

import { parseArgs } from 'node:util'
import { startMcpStdioServer } from '../adapters/mcp/server.ts'
import type { LocalKnowledgeDenseIndex, LocalKnowledgeRerank, LocalKnowledgeRetrieval } from '../core/config.ts'
import { numberOption, required, type CliInput, type CliOutput } from './options.ts'

/**
 * Launch the MCP stdio server against one immutable local knowledge index.
 * @param argv - CLI flags after `mcp`.
 * @param stdin - JSON-RPC input stream.
 * @param stdout - JSON-RPC output stream.
 * @returns process exit code (0 on clean EOF).
 */
export async function runMcp(argv: readonly string[], stdin: CliInput, stdout: CliOutput): Promise<number> {
  const { values } = parseArgs({
    args: [...argv],
    allowPositionals: false,
    strict: true,
    options: {
      index: { type: 'string' },
      'model-cache-dir': { type: 'string' },
      retrieval: { type: 'string', default: 'auto' },
      'dense-index': { type: 'string', default: 'auto' },
      rerank: { type: 'string', default: 'off' },
      'max-results': { type: 'string', default: '5' },
      'candidate-count': { type: 'string', default: '50' },
      'adjacent-chunks': { type: 'string', default: '1' },
      'verify-hashes': { type: 'boolean', default: false },
    },
  })
  const indexDir = required(values.index, 'index')
  const retrieval = values.retrieval
  if (retrieval !== 'auto' && retrieval !== 'bm25' && retrieval !== 'dense' && retrieval !== 'hybrid') {
    throw new TypeError('--retrieval must be auto, bm25, dense, or hybrid')
  }
  const denseIndex = values['dense-index']
  if (denseIndex !== 'auto' && denseIndex !== 'exact' && denseIndex !== 'hnsw') {
    throw new TypeError('--dense-index must be auto, exact, or hnsw')
  }
  const rerank = values.rerank
  if (rerank !== 'auto' && rerank !== 'on' && rerank !== 'off') {
    throw new TypeError('--rerank must be auto, on, or off')
  }
  const allowedRetrieval: Array<Exclude<LocalKnowledgeRetrieval, 'auto'>> = retrieval === 'bm25'
    ? ['bm25']
    : ['bm25', 'dense', 'hybrid']
  const allowedRerank = rerank !== 'off'
  await startMcpStdioServer({
    engine: {
      indexDir,
      verifyPayloadHashes: values['verify-hashes'],
      defaultRetrieval: retrieval as LocalKnowledgeRetrieval,
      defaultDenseIndex: denseIndex as LocalKnowledgeDenseIndex,
      defaultRerank: rerank as LocalKnowledgeRerank,
      allowedRetrieval,
      allowedRerank,
      candidateCount: numberOption(values['candidate-count'], 'candidate-count'),
      adjacentChunkCount: numberOption(values['adjacent-chunks'], 'adjacent-chunks'),
      ...(values['model-cache-dir'] === undefined ? {} : { modelCacheDir: required(values['model-cache-dir'], 'model-cache-dir') }),
    },
    tool: {
      maxResults: numberOption(values['max-results'], 'max-results'),
    },
    input: stdin,
    output: stdout,
  })
  return 0
}
