# zhichen-rag-local

无需远程向量数据库的本地不可变 RAG 检索引擎，集成了 Node.js 内置 SQLite FTS5 BM25（`mixed-zh-en-v2` 中文词粒度分词与查询侧虚词过滤）、本地 BGE-M3 ONNX 向量、USearch HNSW、RRF 混合检索以及可选的 BGE 跨编码器重排。

## 在 DeepSeek Harness 中快速启用

1. 使用内置 CLI 构建本地索引：

```sh
npx zhichen-rag-local prepare-models --model-cache-dir ./model-cache --tokenizer-only
npx zhichen-rag-local index \
  --corpus ./corpus.jsonl \
  --output ./index \
  --model-cache-dir ./model-cache \
  --components bm25
```

2. 在 profile 的 `cordis.patch.yml`（或 DSH Web 插件页）中为 `knowledge-local` 配置 `indexDir` 并启用该行：

```yaml
- id: knowledge-local
  disabled: false
  config:
    indexDir: /absolute/path/to/index
    defaultRetrieval: bm25
    allowedRetrieval: [bm25]
    allowedRerank: false
```

如需启用 Dense / `auto` / Hybrid 检索，请在建库时传入 `--components bm25,dense`，配置 `modelCacheDir` 并保持默认的 `defaultRetrieval: auto`。
