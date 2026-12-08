import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import {
  analyzerIcuVersion,
  analyzeBm25,
  analyzeBm25Query,
  analyzeEnglishV1,
  analyzeMixedZhEnV1,
  analyzeMixedZhEnV2,
  analyzeMixedZhEnV2Query,
  DEFAULT_BM25_ANALYZER,
  ENGLISH_ANALYZER,
  MIXED_ZH_EN_V1_ANALYZER,
  MIXED_ZH_EN_V2_ANALYZER,
} from '../src/core/bm25.ts'
import { compareCodePoints } from '../src/core/ordering.ts'

describe('english-v1', () => {
  it('normalizes case, compatibility characters, letters, and numbers', () => {
    expect(analyzeEnglishV1('Vitamin Ｄ-3, TEST_42!')).toEqual(['vitamin', 'd', '3', 'test', '42'])
    expect(analyzeEnglishV1('---')).toEqual([])
  })

  it('compares Unicode code points and prefix lengths', () => {
    expect(compareCodePoints('a', 'b')).toBeLessThan(0)
    expect(compareCodePoints('a', 'aa')).toBeLessThan(0)
    expect(compareCodePoints('same', 'same')).toBe(0)
  })
})

describe('mixed-zh-en-v1', () => {
  it('encodes Latin words, numbers, underscores, Han unigrams, and Han bigrams', () => {
    expect(analyzeMixedZhEnV1('API＿v２ 中文 A.P.I.')).toEqual([
      'w_api_v2',
      'c1_4e2d',
      'c2_4e2d_6587',
      'c1_6587',
      'w_a',
      'w_p',
      'w_i',
    ])
  })

  it('uses punctuation as a boundary and emits ASCII-safe terms', () => {
    const terms = analyzeMixedZhEnV1('Café—检索，实验！')
    expect(terms).toEqual([
      'w_cafxe9_',
      'c1_68c0',
      'c2_68c0_7d22',
      'c1_7d22',
      'c1_5b9e',
      'c2_5b9e_9a8c',
      'c1_9a8c',
    ])
    expect(terms.every(term => /^[\x00-\x7F]+$/u.test(term))).toBe(true)
    expect(analyzeMixedZhEnV1('---')).toEqual([])
  })

  it('dispatches through analyzeBm25 according to the recorded analyzer revision', () => {
    expect(analyzeBm25(ENGLISH_ANALYZER, 'Hello World')).toEqual(['hello', 'world'])
    expect(analyzeBm25(MIXED_ZH_EN_V1_ANALYZER, 'Hello 中文')).toEqual(['w_hello', 'c1_4e2d', 'c2_4e2d_6587', 'c1_6587'])
    expect(analyzeBm25(MIXED_ZH_EN_V2_ANALYZER, 'Hello 中文')).toEqual(['w_hello', 'c2_4e2d_6587'])
    expect(analyzeBm25Query(ENGLISH_ANALYZER, 'Hello World')).toEqual(['hello', 'world'])
    expect(analyzeBm25Query(MIXED_ZH_EN_V1_ANALYZER, '这是什么')).toEqual(analyzeMixedZhEnV1('这是什么'))
    expect(DEFAULT_BM25_ANALYZER).toBe(MIXED_ZH_EN_V2_ANALYZER)
  })
})

describe('mixed-zh-en-v2', () => {
  it('segments contiguous Han runs into words while preserving exact Latin, digit, and underscore terms', () => {
    expect(analyzeMixedZhEnV2('API＿v２ 中文 A.P.I.')).toEqual([
      'w_api_v2',
      'c2_4e2d_6587',
      'w_a',
      'w_p',
      'w_i',
    ])
    expect(analyzeMixedZhEnV2('Café—检索，实验！')).toEqual([
      'w_cafxe9_',
      'c2_68c0_7d22',
      'c2_5b9e_9a8c',
    ])
    expect(analyzeMixedZhEnV2('---')).toEqual([])
  })

  it('filters Chinese function words at query time while keeping negation, exact terms, and all-stopword fallback', () => {
    expect(analyzeMixedZhEnV2Query('什么是退款政策？')).toEqual(analyzeMixedZhEnV2('退款政策'))
    expect(analyzeMixedZhEnV2Query('ERR_CONN_TIMEOUT 是什么')).toEqual(['w_err_conn_timeout'])
    expect(analyzeMixedZhEnV2Query('不支持退款')).toEqual(analyzeMixedZhEnV2('不支持退款'))
    expect(analyzeMixedZhEnV2Query('这是什么')).toEqual(analyzeMixedZhEnV2('这是什么'))
    expect(analyzeBm25Query(MIXED_ZH_EN_V2_ANALYZER, '什么是退款政策？')).toEqual(analyzeMixedZhEnV2('退款政策'))
  })

  it('preserves error codes, camelCase, snake_case, paths, URLs, and surrogate-pair Han code points', () => {
    const exactCases = [
      'ERR_CONN_TIMEOUT',
      'getUserById',
      'snake_case_identifier',
      '/etc/nginx/nginx.conf',
      'packages/experimental/knowledge-local/src/bm25.ts',
      'https://example.com/api/v1/users?id=12345',
      '0xdeadbeef',
    ]
    for (const input of exactCases) {
      expect(analyzeMixedZhEnV2(input)).toEqual(analyzeMixedZhEnV1(input))
    }
    expect(analyzeMixedZhEnV2('数据库连接池报错ERR_CONN_TIMEOUT排查步骤')).toContain('w_err_conn_timeout')
    expect(analyzeMixedZhEnV2('𠮷')).toEqual(['c1_20bb7'])
    expect(analyzeMixedZhEnV2('Café—检索，实验！𠮷').every(term => /^[\x00-\x7F]+$/u.test(term))).toBe(true)
  })

  it('resolves ICU version only for mixed-zh-en-v2 and fails loud when ICU is unavailable', () => {
    expect(analyzerIcuVersion(ENGLISH_ANALYZER)).toBeUndefined()
    expect(analyzerIcuVersion(MIXED_ZH_EN_V1_ANALYZER)).toBeUndefined()
    expect(analyzerIcuVersion(MIXED_ZH_EN_V2_ANALYZER)).toBe(process.versions['icu'])
    expect(analyzerIcuVersion(MIXED_ZH_EN_V2_ANALYZER, { icu: '77.1' })).toBe('77.1')
    expect(() => analyzerIcuVersion(MIXED_ZH_EN_V2_ANALYZER, {})).toThrow('runtime ICU version is unavailable')
    expect(() => analyzerIcuVersion(MIXED_ZH_EN_V2_ANALYZER, { icu: '   ' })).toThrow('runtime ICU version is unavailable')
  })

  it('reduces Chinese term inflation and avoids single-character distractor noise compared to mixed-zh-en-v1', () => {
    const query = '年度订阅支付成功后多少天内可以申请全额退款'
    const v1Terms = analyzeMixedZhEnV1(query)
    const v2Terms = analyzeMixedZhEnV2(query)
    expect(v2Terms.length).toBeLessThan(v1Terms.length / 2)

    const filler = '本章节介绍日常研发规范与基础环境准备，包含依赖安装、目录结构说明以及常见问题记录。'.repeat(3)
    const documents = [
      `${filler}退款政策说明：个人用户购买年度订阅后可申请退还费用。${filler}`,
      '后退一步付款方式行政对策退步扣款行政对策',
      '退场时确认付款与款项状态，遵守市政策划规范。',
      '辞退人员结算款项按财政决策执行。',
      '普通公告：本周五晚间例行维护，请提前保存工作进度。',
    ]
    const searchWith = (analyzer: typeof MIXED_ZH_EN_V1_ANALYZER | typeof MIXED_ZH_EN_V2_ANALYZER) => {
      const database = new DatabaseSync(':memory:')
      try {
        database.exec("CREATE VIRTUAL TABLE bm25_fts USING fts5(analyzed, detail='column', tokenize='unicode61 tokenchars _')")
        const insert = database.prepare('INSERT INTO bm25_fts(rowid, analyzed) VALUES (?, ?)')
        documents.forEach((doc, index) => insert.run(index, analyzeBm25(analyzer, doc).join(' ')))
        const tokens = [...new Set(analyzeBm25(analyzer, '退款政策'))]
        const expression = tokens.map(token => `"${token}"`).join(' OR ')
        return database.prepare('SELECT rowid FROM bm25_fts WHERE bm25_fts MATCH ? ORDER BY bm25(bm25_fts), rowid')
          .all(expression)
          .map(row => (row as { rowid: number }).rowid)
      } finally {
        database.close()
      }
    }

    expect(searchWith(MIXED_ZH_EN_V1_ANALYZER).length).toBeGreaterThan(1)
    expect(searchWith(MIXED_ZH_EN_V2_ANALYZER)).toEqual([0])
  })
})
