/**
 * Zero-dependency Model Context Protocol (MCP) stdio server adapter for `zhichen-rag-local`.
 * Exposes the read-only `knowledge_search` tool over JSON-RPC 2.0 newline-delimited stdio.
 * @module zhichen-rag-local/mcp
 */

import { createInterface } from 'node:readline'
import type { LocalKnowledgeConfig } from '../../core/config.ts'
import { LocalKnowledgeEngine } from '../../core/engine.ts'
import type { KnowledgeSearcher } from '../../core/types.ts'
import {
  buildKnowledgeSearchPrompt,
  collectKnowledgeResult,
  renderKnowledgeResult,
  resolveKnowledgeToolConfig,
  type KnowledgeToolConfig,
  type ResolvedKnowledgeToolConfig,
} from '../../tool/search.ts'

const DEFAULT_PROTOCOL_VERSION = '2025-03-26'
const SERVER_NAME = 'zhichen-rag-local'

interface JsonRpcRequest {
  readonly jsonrpc?: unknown
  readonly id?: string | number | null
  readonly method?: unknown
  readonly params?: unknown
}

interface JsonRpcResponse {
  readonly jsonrpc: '2.0'
  readonly id: string | number | null
  readonly result?: unknown
  readonly error?: { readonly code: number; readonly message: string }
}

/** Options controlling MCP server metadata and tool bounds. */
export interface McpServerOptions extends KnowledgeToolConfig {
  /** Server name reported during MCP `initialize`. Defaults to `zhichen-rag-local`. */
  readonly serverName?: string
  /** Server version reported during MCP `initialize`. Defaults to `0.1.0`. */
  readonly serverVersion?: string
}

/** In-process MCP JSON-RPC handler over any `KnowledgeSearcher`. */
export interface KnowledgeMcpHandler {
  /** Handle one parsed JSON-RPC message; returns `undefined` for notifications. */
  handleMessage(message: unknown): Promise<JsonRpcResponse | undefined>
  /** Handle one raw UTF-8 JSON line; returns a serialized JSON line or `undefined` for notifications. */
  handleLine(line: string): Promise<string | undefined>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorResponse(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function toolDefinition() {
  return {
    name: 'knowledge_search',
    description: 'Search the configured local knowledge base for grounded evidence relevant to a natural-language query.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          description: 'Natural-language or exact-identifier evidence search query.',
        },
        asOf: {
          type: 'string',
          description: 'Optional explicit-timezone RFC 3339 instant for historical or future validity filtering.',
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  }
}

/**
 * Create a transport-neutral MCP JSON-RPC handler backed by any `KnowledgeSearcher`.
 * @param searcher - initialized knowledge engine or custom searcher implementation.
 * @param options - optional tool bounds and server metadata.
 * @returns handler capable of serving MCP requests over stdio or custom transports.
 */
export function createKnowledgeMcpHandler(
  searcher: KnowledgeSearcher,
  options: McpServerOptions = {},
): KnowledgeMcpHandler {
  const toolConfig: ResolvedKnowledgeToolConfig = resolveKnowledgeToolConfig(options)
  const serverName = options.serverName ?? SERVER_NAME
  const serverVersion = options.serverVersion ?? '0.1.0'

  const handleMessage = async (message: unknown): Promise<JsonRpcResponse | undefined> => {
    if (!isRecord(message)) return errorResponse(null, -32600, 'Invalid Request')
    const request = message as JsonRpcRequest
    const hasId = Object.hasOwn(request, 'id')
    const id = (typeof request.id === 'string' || typeof request.id === 'number' || request.id === null)
      ? request.id
      : null
    if (request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      return hasId ? errorResponse(id, -32600, 'Invalid Request') : undefined
    }
    // Notifications have no `id` and expect no response.
    if (!hasId) return undefined

    switch (request.method) {
      case 'initialize': {
        const params = isRecord(request.params) ? request.params : {}
        const protocolVersion = typeof params['protocolVersion'] === 'string' && params['protocolVersion'].length > 0
          ? params['protocolVersion']
          : DEFAULT_PROTOCOL_VERSION
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: serverName, version: serverVersion },
            instructions: buildKnowledgeSearchPrompt(toolConfig.maxSearchesPerTurn),
          },
        }
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} }
      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: { tools: toolConfig.enabled ? [toolDefinition()] : [] },
        }
      case 'tools/call': {
        if (!toolConfig.enabled) {
          return errorResponse(id, -32602, 'knowledge_search is disabled')
        }
        const params = isRecord(request.params) ? request.params : undefined
        if (params === undefined || params['name'] !== 'knowledge_search') {
          return errorResponse(id, -32602, `Unknown tool: ${String(params?.['name'])}`)
        }
        const rawArgs = isRecord(params['arguments']) ? params['arguments'] : {}
        const rawQuery = rawArgs['query']
        const rawAsOf = rawArgs['asOf']
        if (typeof rawQuery !== 'string' || rawQuery.trim().length === 0) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'knowledge_search: query must be a non-empty string' }],
              isError: true,
            },
          }
        }
        const query = rawQuery.trim()
        if (Array.from(query).length > toolConfig.queryMaxChars) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: `knowledge_search: query must not exceed ${toolConfig.queryMaxChars} characters` }],
              isError: true,
            },
          }
        }
        if (rawAsOf !== undefined && typeof rawAsOf !== 'string') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'knowledge_search: asOf must be an RFC 3339 string when provided' }],
              isError: true,
            },
          }
        }
        try {
          const searchResult = await searcher.search(
            {
              query,
              maxResults: toolConfig.maxResults,
              ...(rawAsOf === undefined ? {} : { asOf: rawAsOf }),
            },
            AbortSignal.timeout(toolConfig.timeoutMs),
          )
          const projected = collectKnowledgeResult(
            searchResult.hits,
            toolConfig.hitMaxChars,
            toolConfig.outputMaxChars,
          )
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: renderKnowledgeResult(projected) }],
              structuredContent: projected,
              isError: false,
            },
          }
        } catch (error) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
              isError: true,
            },
          }
        }
      }
      default:
        return errorResponse(id, -32601, `Method not found: ${request.method}`)
    }
  }

  const handleLine = async (line: string): Promise<string | undefined> => {
    const trimmed = line.trim()
    if (trimmed.length === 0) return undefined
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed) as unknown
    } catch {
      return JSON.stringify(errorResponse(null, -32700, 'Parse error'))
    }
    const response = await handleMessage(parsed)
    return response === undefined ? undefined : JSON.stringify(response)
  }

  return { handleMessage, handleLine }
}

/** Configuration for launching a standalone MCP stdio server over a local knowledge index. */
export interface StartMcpStdioServerOptions {
  readonly engine: LocalKnowledgeConfig
  readonly tool?: McpServerOptions
  readonly input?: NodeJS.ReadableStream
  readonly output?: Pick<NodeJS.WriteStream, 'write'>
}

/**
 * Open a `LocalKnowledgeEngine`, serve MCP JSON-RPC requests over stdio until EOF, and close cleanly.
 * @param options - local engine config, optional tool bounds, and stdio streams.
 */
export async function startMcpStdioServer(options: StartMcpStdioServerOptions): Promise<void> {
  const engine = new LocalKnowledgeEngine(options.engine)
  await engine.open()
  const handler = createKnowledgeMcpHandler(engine, options.tool)
  const input = options.input ?? process.stdin
  const output = options.output ?? process.stdout
  const lines = createInterface({ input, crlfDelay: Infinity })
  let pending = Promise.resolve()
  try {
    await new Promise<void>((resolve) => {
      lines.on('line', (line) => {
        pending = pending.then(async () => {
          const reply = await handler.handleLine(line)
          if (reply !== undefined) output.write(`${reply}\n`)
        })
      })
      lines.once('close', () => {
        void pending.finally(resolve)
      })
    })
  } finally {
    lines.close()
    await engine.close()
  }
}
