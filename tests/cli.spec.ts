import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runCli } from '../src/cli/cli.ts'
import { buildKnowledgeIndex, type ChunkTokenizer } from '../src/index.ts'

const dirs: string[] = []
const whitespaceTokenizer: ChunkTokenizer = {
  countTokens(text) {
    return text.match(/\S+/gu)?.length ?? 0
  },
}

function sink() {
  let output = ''
  return {
    write(chunk: string) {
      output += chunk
      return true
    },
    get output() {
      return output
    },
  }
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

describe('zhichen-rag-local CLI', () => {
  it('prints help, verifies a built index, and rejects unknown commands', async () => {
    const helpOut = sink()
    expect(await runCli(['--help'], helpOut, sink())).toBe(0)
    expect(helpOut.output).toContain('Usage: zhichen-rag-local')

    const errOut = sink()
    expect(await runCli(['unknown'], sink(), errOut)).toBe(2)
    expect(errOut.output).toContain('unknown command')

    const root = await mkdtemp(join(tmpdir(), 'zhichen-rag-cli-'))
    dirs.push(root)
    const indexDir = join(root, 'index')
    await buildKnowledgeIndex({
      corpusText: '{"id":"doc-1","text":"中文测试"}',
      outputDir: indexDir,
      tokenizer: whitespaceTokenizer,
      chunking: { maxTokens: 16, overlapTokens: 0 },
    })

    const verifyOut = sink()
    expect(await runCli(['verify', '--index', indexDir], verifyOut, sink())).toBe(0)
    expect(JSON.parse(verifyOut.output)).toMatchObject({
      index: indexDir,
      payloads: [{ path: 'knowledge.sqlite' }],
    })
  })
})
