import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildKnowledgeIndex,
  LocalKnowledgeEngine,
  verifyKnowledgeIndex,
  type ChunkTokenizer,
} from '../src/index.ts'

const dirs: string[] = []
const whitespaceTokenizer: ChunkTokenizer = {
  countTokens(text) {
    return text.match(/\S+/gu)?.length ?? 0
  },
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('LocalKnowledgeEngine (harness-agnostic)', () => {
  it('opens, queries Chinese and exact identifiers, filters validity, expands adjacent chunks, and closes cleanly', async () => {
    const root = await mkdtemp(join(tmpdir(), 'zhichen-rag-engine-'))
    dirs.push(root)
    const indexDir = join(root, 'index')
    const manifest = await buildKnowledgeIndex({
      corpusText: [
        JSON.stringify({
          id: 'policy-old',
          title: '退款政策',
          text: '旧版退款政策支持7天退货。',
          sourceVersion: '1',
          validUntil: '2026-01-01T00:00:00.000Z',
        }),
        JSON.stringify({
          id: 'policy-new',
          title: '退款政策',
          text: '新版退款政策支持三十天内全额退款。 报错码 ERR_CONN_TIMEOUT 请检查连接池。 后续补充说明。',
          sourceVersion: '2',
          validFrom: '2026-01-01T00:00:00.000Z',
          supersedes: 'policy-old',
        }),
      ].join('\n'),
      outputDir: indexDir,
      tokenizer: whitespaceTokenizer,
      chunking: { maxTokens: 2, overlapTokens: 0 },
    })
    expect(manifest.createdBy.package).toBe('zhichen-rag-local')
    expect(manifest.bm25.analyzer).toBe('mixed-zh-en-v2')
    expect((await verifyKnowledgeIndex(indexDir)).bm25.icuVersion).toBe(process.versions['icu'])

    const engine = new LocalKnowledgeEngine({
      indexDir,
      defaultRetrieval: 'bm25',
      allowedRetrieval: ['bm25'],
      allowedRerank: false,
      adjacentChunkCount: 1,
    })

    await expect(engine.search({ query: '退款政策', maxResults: 1 })).rejects.toThrow('call open() first')
    await engine.open()

    const current = await engine.search({
      query: '什么是退款政策？',
      maxResults: 2,
      asOf: '2026-06-01T00:00:00.000Z',
    })
    expect(current.hits.length).toBeGreaterThan(0)
    expect(current.hits.every(hit => hit.documentId === 'policy-new')).toBe(true)

    const exact = await engine.search({
      query: 'ERR_CONN_TIMEOUT',
      maxResults: 1,
      asOf: '2026-06-01T00:00:00.000Z',
    })
    expect(exact.hits[0]?.documentId).toBe('policy-new')
    expect(exact.hits[0]?.previousText).toContain('三十天内全额退款')
    expect(exact.hits[0]?.nextText).toContain('后续补充说明')

    const historical = await engine.search({
      query: '退款政策',
      maxResults: 2,
      asOf: '2025-06-01T00:00:00.000Z',
    })
    expect(historical.hits.map(hit => hit.documentId)).toEqual(['policy-old'])

    const controller = new AbortController()
    controller.abort()
    await expect(engine.search({ query: '退款政策', maxResults: 1 }, controller.signal)).rejects.toThrow('cancelled')

    await engine.close()
    await engine.close()
    await expect(engine.search({ query: '退款政策', maxResults: 1 })).rejects.toThrow('closed')
  })
})
