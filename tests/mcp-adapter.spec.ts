import { PassThrough } from 'node:stream'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createKnowledgeMcpHandler, startMcpStdioServer } from '../src/adapters/mcp/index.ts'
import { buildKnowledgeIndex, LocalKnowledgeEngine, type ChunkTokenizer } from '../src/index.ts'

const dirs: string[] = []
const whitespaceTokenizer: ChunkTokenizer = {
  countTokens(text) {
    return text.match(/\S+/gu)?.length ?? 0
  },
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('MCP stdio adapter (zhichen-rag-local/mcp)', () => {
  it('handles initialize, ping, tools/list, tools/call, notifications, and error cases', async () => {
    const root = await mkdtemp(join(tmpdir(), 'zhichen-rag-mcp-'))
    dirs.push(root)
    const indexDir = join(root, 'index')
    await buildKnowledgeIndex({
      corpusText: JSON.stringify({
        id: 'policy-1',
        title: '退款政策',
        text: '年度订阅支持三十天内全额退款，错误码 ERR_REFUND_LOCKED 请联系人工处理。',
      }),
      outputDir: indexDir,
      tokenizer: whitespaceTokenizer,
      chunking: { maxTokens: 32, overlapTokens: 0 },
    })

    const engine = new LocalKnowledgeEngine({
      indexDir,
      defaultRetrieval: 'bm25',
      allowedRetrieval: ['bm25'],
      allowedRerank: false,
    })
    await engine.open()
    try {
      const handler = createKnowledgeMcpHandler(engine, { maxResults: 3 })

      const init = await handler.handleMessage({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26' },
      })
      expect(init?.result).toMatchObject({
        protocolVersion: '2025-03-26',
        serverInfo: { name: 'zhichen-rag-local' },
        capabilities: { tools: {} },
      })

      // Notifications yield no response.
      expect(await handler.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeUndefined()
      expect(await handler.handleMessage({ jsonrpc: '2.0', id: 2, method: 'ping' })).toEqual({
        jsonrpc: '2.0',
        id: 2,
        result: {},
      })

      const listed = await handler.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
      expect((listed?.result as { tools: Array<{ name: string }> }).tools.map(t => t.name)).toEqual(['knowledge_search'])

      const called = await handler.handleMessage({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knowledge_search', arguments: { query: '什么是退款政策？' } },
      })
      const callResult = called?.result as { isError: boolean; content: Array<{ text: string }>; structuredContent: { evidence: Array<{ documentId: string }> } }
      expect(callResult.isError).toBe(false)
      expect(callResult.content[0]?.text).toContain('policy-1')
      expect(callResult.structuredContent.evidence[0]?.documentId).toBe('policy-1')

      const badQuery = await handler.handleMessage({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'knowledge_search', arguments: { query: '   ' } },
      })
      expect((badQuery?.result as { isError: boolean }).isError).toBe(true)

      const unknownMethod = await handler.handleMessage({ jsonrpc: '2.0', id: 6, method: 'unknown/method' })
      expect(unknownMethod?.error?.code).toBe(-32601)

      const parseErr = JSON.parse((await handler.handleLine('{'))!) as { error: { code: number } }
      expect(parseErr.error.code).toBe(-32700)
    } finally {
      await engine.close()
    }
  })

  it('serves newline-delimited JSON-RPC over stdio streams and closes cleanly on EOF', async () => {
    const root = await mkdtemp(join(tmpdir(), 'zhichen-rag-mcp-stdio-'))
    dirs.push(root)
    const indexDir = join(root, 'index')
    await buildKnowledgeIndex({
      corpusText: JSON.stringify({ id: 'ops-1', text: '排查报错码 ERR_CONN_TIMEOUT 步骤说明。' }),
      outputDir: indexDir,
      tokenizer: whitespaceTokenizer,
      chunking: { maxTokens: 32, overlapTokens: 0 },
    })

    const input = new PassThrough()
    let outputText = ''
    const output = {
      write(chunk: string) {
        outputText += chunk
        return true
      },
    }

    const serverPromise = startMcpStdioServer({
      engine: {
        indexDir,
        defaultRetrieval: 'bm25',
        allowedRetrieval: ['bm25'],
        allowedRerank: false,
      },
      input,
      output,
    })

    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'knowledge_search', arguments: { query: 'ERR_CONN_TIMEOUT' } } })}\n`)
    input.end()
    await serverPromise

    const replies = outputText.trim().split('\n').map(line => JSON.parse(line) as { id: number; result: { isError: boolean; content: Array<{ text: string }> } })
    expect(replies).toHaveLength(1)
    expect(replies[0]?.result.isError).toBe(false)
    expect(replies[0]?.result.content[0]?.text).toContain('ops-1')
  })
})
