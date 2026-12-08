# zhichen-rag-local

Local immutable RAG engine with zero remote vector database requirement. Combines Node.js built-in SQLite FTS5 BM25 (`mixed-zh-en-v2` word segmentation + Chinese query stopword filtering), local BGE-M3 ONNX embeddings, USearch HNSW, Reciprocal Rank Fusion Hybrid mode, and optional BGE cross-encoder reranking.

## Quick setup in DeepSeek Harness

1. Build a local index using the bundled CLI:

```sh
npx zhichen-rag-local prepare-models --model-cache-dir ./model-cache --tokenizer-only
npx zhichen-rag-local index \
  --corpus ./corpus.jsonl \
  --output ./index \
  --model-cache-dir ./model-cache \
  --components bm25
```

2. Configure `indexDir` on `knowledge-local` and enable the row in your profile `cordis.patch.yml` (or in the DSH Plugins page):

```yaml
- id: knowledge-local
  disabled: false
  config:
    indexDir: /absolute/path/to/index
    defaultRetrieval: bm25
    allowedRetrieval: [bm25]
    allowedRerank: false
```

For Dense / `auto` / Hybrid retrieval, build with `--components bm25,dense`, set `modelCacheDir`, and keep the default `defaultRetrieval: auto`.
