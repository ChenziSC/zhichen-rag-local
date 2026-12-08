/** Deterministic lexical analysis for the SQLite FTS5 index. */

/** Stable identifier of the first English analyzer revision. */
export const ENGLISH_ANALYZER = 'english-v1'
/** Stable identifier of the unigram-and-bigram mixed Chinese and English analyzer revision. */
export const MIXED_ZH_EN_V1_ANALYZER = 'mixed-zh-en-v1'
/** Stable identifier of the word-segmented mixed Chinese and English analyzer revision. */
export const MIXED_ZH_EN_V2_ANALYZER = 'mixed-zh-en-v2'
/** Default lexical analyzer used when constructing new local knowledge indexes. */
export const DEFAULT_BM25_ANALYZER = MIXED_ZH_EN_V2_ANALYZER
/** Analyzer revisions supported by version-four indexes. */
export type KnowledgeBm25Analyzer =
  | typeof ENGLISH_ANALYZER
  | typeof MIXED_ZH_EN_V1_ANALYZER
  | typeof MIXED_ZH_EN_V2_ANALYZER

// Stateless ECMA-402 segmenter reused across pure Han runs in `mixed-zh-en-v2`.
const zhCnWordSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })

// Domain-independent Chinese grammatical particles, pronouns, conjunctions, and question words
// dropped from `mixed-zh-en-v2` queries when at least one content term remains.
// Negation terms (e.g. 不/无/非/没/没有) stay searchable.
const ZH_QUERY_STOPWORDS: ReadonlySet<string> = new Set([
  '的', '了', '着', '过', '吗', '呢', '吧', '啊', '呀', '哇', '嘛', '哦', '哈', '地', '得', '之', '么',
  '是', '在', '有', '和', '与', '及', '或', '或者', '跟', '并', '并且', '而且', '以及',
  '把', '被', '给', '对', '对于', '关于', '于', '将', '向', '从', '由', '为', '以',
  '就', '都', '也', '还', '又', '再', '只', '才', '很', '更', '最', '太', '已经', '正在',
  '因为', '所以', '但是', '不过', '如果', '虽然', '然后', '还是',
  '我', '你', '他', '她', '它', '我们', '你们', '他们', '自己',
  '这', '那', '这个', '那个', '这些', '那些', '这里', '那里',
  '哪', '哪个', '哪些', '哪里', '哪儿', '谁',
  '什么', '怎么', '怎样', '怎么样', '怎么办', '如何', '为什么', '为何', '多少', '是否', '是不是', '能不能',
  '一下', '一个', '一些', '一种', '请问',
])

/** One scored ordinal before projection to a knowledge hit. */
export interface Bm25Match {
  readonly ordinal: number
  readonly score: number
}

/**
 * Resolve the runtime ICU data version required by one analyzer revision.
 * @param analyzer - configured or recorded BM25 analyzer revision.
 * @param versions - runtime version map; defaults to `process.versions`.
 * @returns non-empty ICU version for ICU-backed analyzers, or `undefined` when ICU-independent.
 */
export function analyzerIcuVersion(
  analyzer: KnowledgeBm25Analyzer,
  versions: Readonly<Record<string, string | undefined>> = process.versions,
): string | undefined {
  if (analyzer !== MIXED_ZH_EN_V2_ANALYZER) return undefined
  const icuVersion = versions['icu']
  if (typeof icuVersion !== 'string' || icuVersion.trim().length === 0) {
    throw new TypeError(`knowledge-local: Node.js runtime ICU version is unavailable for ${MIXED_ZH_EN_V2_ANALYZER}`)
  }
  return icuVersion
}

/**
 * Normalize and tokenize English baseline input.
 * @param text - source or query text.
 * @returns normalized lowercase letter-or-number tokens.
 */
export function analyzeEnglishV1(text: string): string[] {
  return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

function encodeWord(value: string): string {
  let encoded = 'w_'
  for (const character of value) {
    encoded += /^[a-z0-9_]$/u.test(character)
      ? character
      : `x${(character.codePointAt(0) as number).toString(16)}_`
  }
  return encoded
}

function encodeHan(characters: readonly string[]): string {
  return `c${characters.length}_${characters
    .map(character => (character.codePointAt(0) as number).toString(16))
    .join('_')}`
}

function scanMixedZhEn(
  text: string,
  onWord: (word: string) => void,
  onHanRun: (han: readonly string[]) => void,
): void {
  const normalized = text.normalize('NFKC').toLowerCase()
  let word = ''
  let han: string[] = []
  const flushWord = (): void => {
    if (word.length > 0) onWord(word)
    word = ''
  }
  const flushHan = (): void => {
    if (han.length > 0) onHanRun(han)
    han = []
  }
  for (const character of normalized) {
    if (/^[\p{Script=Latin}\p{N}_]$/u.test(character)) {
      flushHan()
      word += character
    } else if (/^\p{Script=Han}$/u.test(character)) {
      flushWord()
      han.push(character)
    } else {
      flushWord()
      flushHan()
    }
  }
  flushWord()
  flushHan()
}

function analyzeMixedZhEn(text: string, flushHanRun: (han: readonly string[], terms: string[]) => void): string[] {
  const terms: string[] = []
  scanMixedZhEn(
    text,
    word => terms.push(encodeWord(word)),
    (han) => { flushHanRun(han, terms) },
  )
  return terms
}

/**
 * Analyze mixed Chinese and English text into ASCII-safe FTS5 terms using Han unigrams and bigrams.
 * @param text - source or query text.
 * @returns encoded Latin word terms plus Han unigrams and adjacent bigrams.
 */
export function analyzeMixedZhEnV1(text: string): string[] {
  return analyzeMixedZhEn(text, (han, terms) => {
    for (let index = 0; index < han.length; index += 1) {
      terms.push(encodeHan([han[index] as string]))
      if (index + 1 < han.length) terms.push(encodeHan([han[index] as string, han[index + 1] as string]))
    }
  })
}

/**
 * Analyze mixed Chinese and English text into ASCII-safe FTS5 terms using ICU Chinese word segmentation.
 * @param text - source or query text.
 * @returns encoded Latin/digit/underscore terms plus `zh-CN` word-segmented Han terms.
 */
export function analyzeMixedZhEnV2(text: string): string[] {
  return analyzeMixedZhEn(text, (han, terms) => {
    for (const { segment } of zhCnWordSegmenter.segment(han.join(''))) {
      terms.push(encodeHan(Array.from(segment)))
    }
  })
}

/**
 * Analyze a `mixed-zh-en-v2` search query, dropping high-frequency Chinese function words when content terms remain.
 * @param text - raw search query text.
 * @returns ASCII-safe FTS5 query terms, falling back to unfiltered terms when all terms are stopwords.
 */
export function analyzeMixedZhEnV2Query(text: string): string[] {
  const rawTerms: string[] = []
  const filteredTerms: string[] = []
  scanMixedZhEn(
    text,
    (word) => {
      const encoded = encodeWord(word)
      rawTerms.push(encoded)
      filteredTerms.push(encoded)
    },
    (han) => {
      for (const { segment } of zhCnWordSegmenter.segment(han.join(''))) {
        const encoded = encodeHan(Array.from(segment))
        rawTerms.push(encoded)
        if (!ZH_QUERY_STOPWORDS.has(segment)) filteredTerms.push(encoded)
      }
    },
  )
  return filteredTerms.length > 0 ? filteredTerms : rawTerms
}

/**
 * Run the analyzer declared by an immutable index.
 * @param analyzer - recorded analyzer revision.
 * @param text - source or query text.
 * @returns deterministic FTS5 terms.
 */
export function analyzeBm25(analyzer: KnowledgeBm25Analyzer, text: string): string[] {
  switch (analyzer) {
    case ENGLISH_ANALYZER:
      return analyzeEnglishV1(text)
    case MIXED_ZH_EN_V1_ANALYZER:
      return analyzeMixedZhEnV1(text)
    case MIXED_ZH_EN_V2_ANALYZER:
      return analyzeMixedZhEnV2(text)
  }
}

/**
 * Analyze one search query for the analyzer declared by an immutable index.
 * @param analyzer - recorded analyzer revision.
 * @param text - raw search query text.
 * @returns deterministic FTS5 query terms.
 */
export function analyzeBm25Query(analyzer: KnowledgeBm25Analyzer, text: string): string[] {
  if (analyzer === MIXED_ZH_EN_V2_ANALYZER) return analyzeMixedZhEnV2Query(text)
  return analyzeBm25(analyzer, text)
}
