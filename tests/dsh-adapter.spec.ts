import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { buildKnowledgeIndex, type ChunkTokenizer } from '../src/index.ts'
import { applyKnowledgeTool, LocalKnowledge } from '../src/adapters/dsh/index.ts'

const dirs: string[] = []
const contexts: Context[] = []
const whitespaceTokenizer: ChunkTokenizer = {
  countTokens(text) {
    return text.match(/\S+/gu)?.length ?? 0
  },
}

afterEach(async () => {
  await Promise.all(contexts.splice(0).map(ctx => ctx.fiber.dispose()))
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('DSH Cordis adapter', () => {
  it('mounts LocalKnowledge (`ctx.knowledge`) and tool-knowledge (`knowledge_search`) cleanly', async () => {
    const root = await mkdtemp(join(tmpdir(), 'zhichen-rag-dsh-'))
    dirs.push(root)
    const indexDir = join(root, 'index')
    await buildKnowledgeIndex({
      corpusText: JSON.stringify({
        id: 'guide-1',
        title: '配置说明',
        text: '数据库连接池报错 ERR_CONN_TIMEOUT 时请检查最大连接数。',
      }),
      outputDir: indexDir,
      tokenizer: whitespaceTokenizer,
      chunking: { maxTokens: 32, overlapTokens: 0 },
    })

    const ctx = new Context()
    contexts.push(ctx)

    const registeredTools: Array<{
      name: string
      execute: (args: { query: string; asOf?: string }, exec: { signal?: AbortSignal }) => Promise<unknown>
      output?: { render: (args: unknown, value: unknown) => Array<{ type: string; text: string }> }
    }> = []
    const sections: Array<{ name: string; text: string }> = []
    ctx.provide('tools')
    ctx.provide('systemPrompt')
    ctx.set('tools' as never, {
      register(tool: (typeof registeredTools)[number]) {
        registeredTools.push(tool)
        return () => {}
      },
    } as never)
    ctx.set('systemPrompt' as never, {
      section(section: { name: string; text: string }) {
        sections.push(section)
        return () => {}
      },
    } as never)

    await ctx.plugin(LocalKnowledge, {
      indexDir,
      defaultRetrieval: 'bm25',
      allowedRetrieval: ['bm25'],
      allowedRerank: false,
    })
    await ctx.plugin({ name: 'tool-knowledge', inject: ['knowledge', 'tools', 'systemPrompt'], apply: applyKnowledgeTool }, {})

    expect(sections.map(s => s.name)).toContain('tool:knowledge')
    const searchTool = registeredTools.find(t => t.name === 'knowledge_search')
    expect(searchTool).toBeDefined()

    const result = await searchTool!.execute({ query: 'ERR_CONN_TIMEOUT' }, {})
    const rendered = searchTool!.output!.render({}, result)[0]!.text
    expect(rendered).toContain('guide-1')
    expect(rendered).toContain('ERR_CONN_TIMEOUT')
  })
})
