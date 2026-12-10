# zhichen-rag-local

[中文](README.md) | English

Local, immutable RAG engine backed by Node.js SQLite FTS5 BM25 (`mixed-zh-en-v2` word segmentation + query-side Chinese stopword filtering), fixed-revision BGE-M3 ONNX embeddings, USearch HNSW, Reciprocal Rank Fusion Hybrid search, and optional BGE cross-encoder reranking.

Designed as a **single package with cleanly separated layers** (requires **Node.js ≥ 22.20.0**):
- **Harness-agnostic core (`zhichen-rag-local`)**: Zero framework/harness dependencies — usable directly from plain Node.js or adapted to any agent harness (MCP server, OpenAI Agents SDK, Claude Agent SDK, Vercel AI SDK, LangChain, etc.).
- **Offline CLI (`zhichen-rag-local` / `zhichen-rag-local/bin`)**: `prepare-models`, `index`, `verify`, `mcp`.
- **Isolated DeepSeek Harness adapter (`zhichen-rag-local/dsh/*` + `cordis.patch.yml`)**: Installable third-party DSH bundle with optional `@deepseek-ai/*` peer dependencies.

## Architecture & Entrypoints

| Entrypoint | Purpose | DSH dependency |
| --- | --- | --- |
| `zhichen-rag-local` | `LocalKnowledgeEngine`, `buildKnowledgeIndex`, `verifyKnowledgeIndex`, `prepareLocalModels`, BM25 analyzers, harness-neutral tool projection & rendering | None |
| `zhichen-rag-local/bin` | Offline CLI (`prepare-models`, `index`, `verify`, `mcp`) | None |
| `zhichen-rag-local/mcp` | Zero-dependency MCP stdio server exposing `knowledge_search` | None |
| `zhichen-rag-local/dsh` | Barrel for the DeepSeek Harness Cordis adapter | Optional peers |
| `zhichen-rag-local/dsh/knowledge` | Cordis `ctx.knowledge` abstract service | Optional peers |
| `zhichen-rag-local/dsh/provider` | Cordis `LocalKnowledge` provider wrapping `LocalKnowledgeEngine` | Optional peers |
| `zhichen-rag-local/dsh/tool` | Cordis `tool-knowledge` (`knowledge_search`) plugin | Optional peers |

## 1. Use as a Standalone / Harness-Agnostic Library

```sh
npm install zhichen-rag-local
```

```ts
import {
  LocalKnowledgeEngine,
  collectKnowledgeResult,
  renderKnowledgeResult,
} from 'zhichen-rag-local'

const engine = new LocalKnowledgeEngine({
  indexDir: './index',
  defaultRetrieval: 'bm25',
  allowedRetrieval: ['bm25'],
  allowedRerank: false,
})

await engine.open()
try {
  const { hits } = await engine.search({ query: '退款政策', maxResults: 5 })
  const projected = collectKnowledgeResult(hits, 4000, 12000)
  console.log(renderKnowledgeResult(projected))
} finally {
  await engine.close()
}
```

## 2. Offline Model Preparation & Indexing CLI

```sh
# Tokenizer only (for BM25-only indexes)
npx zhichen-rag-local prepare-models --model-cache-dir ./model-cache --tokenizer-only

# Build a BM25 index (defaults to --analyzer mixed-zh-en-v2)
npx zhichen-rag-local index \
  --corpus ./corpus.jsonl \
  --output ./index \
  --model-cache-dir ./model-cache \
  --components bm25 \
  --derived-cache-dir ./document-cache

# Verify payload SHA-256 digests and runtime ICU compatibility
npx zhichen-rag-local verify --index ./index
```

Pass `--components bm25,dense` (and `--include-reranker` during `prepare-models` if needed) to include BGE-M3 Dense vectors and optional HNSW.

## 3. Install as a Third-Party DeepSeek Harness (DSH) Plugin

### Via npm

```sh
dsh plugin --profile demo add zhichen-rag-local
```

> **Native build scripts (pnpm ≥ 10):** `@huggingface/transformers` (`onnxruntime-node`, `protobufjs`) and `usearch` ship install scripts. In the DSH Web Plugins UI you can approve them in one click; for CLI installs, add `allowBuilds: { onnxruntime-node: true, protobufjs: true, usearch: true }` to the profile's `pnpm-workspace.yaml` and re-run `dsh plugin add`.

### Via tarball or local checkout

```sh
pnpm pack
dsh plugin --profile demo add ./zhichen-rag-local-0.1.0.tgz
```

### Via Third-Party Plugin Market (`index.json`)

Host [`market/index.example.json`](market/index.example.json) (updating repository/homepage URLs and `publishTimestamp`) on HTTPS or a Git repo, add that index URL in DSH Plugins → Discover, and install directly from the UI.

### Enable & Configure in DSH

`knowledge-local` installs with `disabled: true` so newly installed profiles never fail before an index exists. Add your index path in the profile's `cordis.patch.yml` (or DSH Web Plugins settings):

```yaml
- id: knowledge-local
  disabled: false
  config:
    indexDir: /absolute/path/to/index
    defaultRetrieval: bm25
    allowedRetrieval: [bm25]
    allowedRerank: false
```

`tool-knowledge` automatically activates and registers `knowledge_search` once `knowledge-local` is enabled.

## 4. Use as an MCP Server (Claude Code, Codex, Cursor, etc.)

`zhichen-rag-local` ships a zero-dependency Model Context Protocol (MCP) stdio server that exposes the read-only `knowledge_search` tool:

```json
{
  "mcpServers": {
    "zhichen-rag-local": {
      "command": "npx",
      "args": [
        "-y",
        "zhichen-rag-local",
        "mcp",
        "--index",
        "/absolute/path/to/index",
        "--retrieval",
        "bm25"
      ]
    }
  }
}
```

Pass `--retrieval auto --model-cache-dir /absolute/path/to/model-cache` to enable Dense / Hybrid retrieval. You can also embed `createKnowledgeMcpHandler` or `startMcpStdioServer` programmatically from `zhichen-rag-local/mcp`.

## Documentation

- [Detailed Documentation (English)](docs/DETAIL.md)
- [详细使用与配置说明（中文）](docs/DETAIL.zh.md)

## License

[MIT](LICENSE)
