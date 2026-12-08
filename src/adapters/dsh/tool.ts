/** DeepSeek Harness (Cordis) tool plugin exposing `knowledge_search`. @module zhichen-rag-local/dsh/tool */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import {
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
  MAX_TIMER_DELAY_MS,
  MAX_TOOL_SEARCHES_PER_TURN,
  MINIMUM_TOOL_OUTPUT_MAX_CHARS,
  renderKnowledgeResult,
  resolveKnowledgeToolConfig,
  type KnowledgeToolConfig,
} from '../../tool/search.ts'
import type {} from './knowledge.ts'

/** Cordis plugin name. */
export const name = 'tool-knowledge'
/** Services required by the knowledge tool. */
export const inject = ['knowledge', 'tools', 'systemPrompt']

/** Deployment-owned bounds for `knowledge_search`. */
export type Config = KnowledgeToolConfig

/** Schemastery loader schema for the knowledge tool. */
export const Config: z<Config> = z.object({
  enabled: z.boolean().default(true),
  maxResults: z.number().step(1).min(1).default(DEFAULT_TOOL_MAX_RESULTS),
  queryMaxChars: z.number().step(1).min(1).default(DEFAULT_TOOL_QUERY_MAX_CHARS),
  hitMaxChars: z.number().step(1).min(1).default(DEFAULT_TOOL_HIT_MAX_CHARS),
  outputMaxChars: z.number().step(1).min(MINIMUM_TOOL_OUTPUT_MAX_CHARS).default(DEFAULT_TOOL_OUTPUT_MAX_CHARS),
  turnOutputMaxChars: z.number().step(1).min(MINIMUM_TOOL_OUTPUT_MAX_CHARS).default(DEFAULT_TOOL_TURN_OUTPUT_MAX_CHARS),
  timeoutMs: z.number().step(1).min(1).max(MAX_TIMER_DELAY_MS).default(DEFAULT_TOOL_TIMEOUT_MS),
  maxSearchesPerTurn: z.number().step(1).min(1).max(MAX_TOOL_SEARCHES_PER_TURN).default(DEFAULT_TOOL_MAX_SEARCHES_PER_TURN),
})

interface TurnUsage {
  readonly turn: number
  count: number
  outputChars: number
  readonly normalizedQueries: Set<string>
}

function normalizeTurnSearch(query: string, asOf: string | undefined): string {
  return `${query.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')}\u0000${asOf ?? ''}`
}

function openTurnNumber(ctx: Context, exec: ToolRunContext): number | undefined {
  const agent = exec.agent
  if (agent === undefined) return undefined
  const agents = ctx.get('agents')
  if (agents === undefined) {
    throw new TypeError('knowledge_search: agent calls require an active agents service')
  }
  const boundary = agents.turnBoundaryOf(agent.session)
  if (boundary.openTurnStartSeq === null) {
    throw new TypeError('knowledge_search: agent calls require an open turn')
  }
  return boundary.lastTurn
}

/** Register the bounded read-only `knowledge_search` tool and its model guidance in DSH. */
export function apply(ctx: Context, config: Config = {}): void {
  const resolved = resolveKnowledgeToolConfig(config)
  if (!resolved.enabled) return
  const turnUsage = new WeakMap<object, TurnUsage>()
  ctx.systemPrompt.section({ name: 'tool:knowledge', order: 114, text: buildKnowledgeSearchPrompt(resolved.maxSearchesPerTurn) })
  ctx.tools.register(defineTool({
    name: 'knowledge_search',
    description: 'Search the configured knowledge base for evidence relevant to a natural-language query.',
    parameters: KNOWLEDGE_SEARCH_TOOL_PARAMETERS,
    output: {
      schema: KNOWLEDGE_SEARCH_RESULT_SCHEMA,
      render: (_args, value) => [{ type: 'text', text: renderKnowledgeResult(value) }],
    },
    timeoutMs: resolved.timeoutMs,
    async execute(args, exec) {
      const query = args.query.trim()
      if (query.length === 0) throw new TypeError('knowledge_search: query must be non-empty')
      if (Array.from(query).length > resolved.queryMaxChars) {
        throw new TypeError(`knowledge_search: query must not exceed ${resolved.queryMaxChars} characters`)
      }
      const turn = openTurnNumber(ctx, exec)
      let citationStart = 1
      let usage: TurnUsage | undefined
      if (turn !== undefined && exec.agent !== undefined) {
        const previous = turnUsage.get(exec.agent)
        usage = previous?.turn === turn
          ? previous
          : { turn, count: 0, outputChars: 0, normalizedQueries: new Set<string>() }
        if (usage.count >= resolved.maxSearchesPerTurn) {
          throw new TypeError(`knowledge_search: current turn is limited to ${resolved.maxSearchesPerTurn} searches`)
        }
        citationStart = usage.count * resolved.maxResults + 1
        usage.count += 1
        turnUsage.set(exec.agent, usage)
        const normalizedQuery = normalizeTurnSearch(query, args.asOf)
        if (usage.normalizedQueries.has(normalizedQuery)) {
          throw new TypeError('knowledge_search: duplicate query in current turn')
        }
        usage.normalizedQueries.add(normalizedQuery)
        if (usage.outputChars >= resolved.turnOutputMaxChars) {
          throw new TypeError('knowledge_search: current turn output budget is exhausted')
        }
      }
      const result = await ctx.knowledge.search({
        query,
        maxResults: resolved.maxResults,
        ...(args.asOf === undefined ? {} : { asOf: args.asOf }),
      }, exec.signal)
      const remainingOutputChars = usage === undefined
        ? resolved.outputMaxChars
        : Math.min(resolved.outputMaxChars, resolved.turnOutputMaxChars - usage.outputChars)
      if (remainingOutputChars < MINIMUM_TOOL_OUTPUT_MAX_CHARS) {
        throw new TypeError('knowledge_search: current turn output budget is exhausted')
      }
      const collected = collectKnowledgeResult(result.hits, resolved.hitMaxChars, remainingOutputChars, citationStart)
      if (usage !== undefined) usage.outputChars += Array.from(renderKnowledgeResult(collected)).length
      return collected
    },
    presentCall: args => ({ card: 'generic', kind: 'search', title: 'Search knowledge', rawInput: args.query }),
    presentResult: (_args, result) => ({
      card: 'generic',
      title: result.isError ? 'Knowledge search failed' : 'Knowledge search complete',
    }),
  }))
}

export { collectKnowledgeResult, renderKnowledgeResult } from '../../tool/search.ts'
export type { KnowledgeEvidence, KnowledgeToolResult } from '../../tool/search.ts'
