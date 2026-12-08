# zhichen-rag-local

[English](README.md) | 中文

无需远程向量数据库的本地不可变 RAG 检索引擎：集成 Node.js 内置 SQLite FTS5 BM25（`mixed-zh-en-v2` 中文词粒度分词 + 查询侧虚词过滤）、固定版本 BGE-M3 ONNX 向量、USearch HNSW、RRF 混合检索与可选 BGE 跨编码器重排。

采用**单包多入口 + 核心与适配层完全解耦**的设计：
- **框架无关核心（`zhichen-rag-local`）**：零宿主框架依赖，可直接用于普通 Node.js 应用，或薄封装适配任意 Agent Harness（MCP Server、OpenAI Agents SDK、Claude Agent SDK、Vercel AI SDK、LangChain 等）。
- **独立离线 CLI（`zhichen-rag-local` / `zhichen-rag-local/bin`）**：提供 `prepare-models`、`index`、`verify` 命令。
- **独立的 DeepSeek Harness 适配层（`zhichen-rag-local/dsh/*` + `cordis.patch.yml`）**：可直接作为第三方组合包（bundle）上架安装，所有 `@deepseek-ai/*` 均为可选 `peerDependencies`。

## 目录与多入口说明

| 导出路径 | 用途 | 是否依赖 DSH |
| --- | --- | --- |
| `zhichen-rag-local` | `LocalKnowledgeEngine`、`buildKnowledgeIndex`、`verifyKnowledgeIndex`、`prepareLocalModels`、BM25 分词器、宿主无关工具投影与安全渲染 | 无 |
| `zhichen-rag-local/bin` | 离线 CLI（`prepare-models`、`index`、`verify`、`mcp`） | 无 |
| `zhichen-rag-local/mcp` | 零依赖 MCP stdio Server（暴露 `knowledge_search`） | 无 |
| `zhichen-rag-local/dsh` | DSH Cordis 适配层统一导出 | 可选 peer |
| `zhichen-rag-local/dsh/knowledge` | Cordis `ctx.knowledge` 抽象服务 | 可选 peer |
| `zhichen-rag-local/dsh/provider` | 封装 `LocalKnowledgeEngine` 的 Cordis 提供方 | 可选 peer |
| `zhichen-rag-local/dsh/tool` | 注册 `knowledge_search` 的 Cordis 工具插件 | 可选 peer |

## 1. 作为通用 Node.js / 其他 Harness 的检索引擎使用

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

## 2. 离线准备模型与构建索引

```sh
# 仅下载分词器（纯 BM25 模式即可使用）
npx zhichen-rag-local prepare-models --model-cache-dir ./model-cache --tokenizer-only

# 构建 BM25 索引（默认 --analyzer mixed-zh-en-v2）
npx zhichen-rag-local index \
  --corpus ./corpus.jsonl \
  --output ./index \
  --model-cache-dir ./model-cache \
  --components bm25 \
  --derived-cache-dir ./document-cache

# 校验索引文件哈希与运行时 ICU 版本一致性
npx zhichen-rag-local verify --index ./index
```

如需构建 Dense / HNSW 向量索引，在 `index` 时传入 `--components bm25,dense`（如需重排，在 `prepare-models` 时增加 `--include-reranker`）。

## 3. 作为第三方插件安装到 DeepSeek Harness（DSH）

### 从 npm 安装

```sh
dsh plugin --profile demo add zhichen-rag-local
```

> **原生依赖构建脚本授权（pnpm ≥ 10）**：`@huggingface/transformers`（`onnxruntime-node`、`protobufjs`）与 `usearch` 含安装脚本。在 DSH Web 插件页安装时可直接弹窗一键授权；若通过 CLI 安装，在 profile 的 `pnpm-workspace.yaml` 中添加 `allowBuilds: { onnxruntime-node: true, protobufjs: true, usearch: true }` 后重新执行 `dsh plugin add` 即可。

### 从本地压缩包安装

```sh
pnpm pack
dsh plugin --profile demo add ./zhichen-rag-local-0.1.0.tgz
```

### 通过第三方插件市场（`index.json`）上架

参考 `market/index.example.json`（替换为你的 GitHub / 主页链接与发布时间戳），托管在 HTTPS 或 Git 仓库后，在 DSH 插件「发现」页添加该索引地址即可供用户浏览并一键安装。

### 在 DSH 中配置并启用

安装后 `knowledge-local` 默认处于 `disabled: true` 状态，避免尚未配置索引目录时导致 profile 启动失败。在对应 profile 的 `cordis.patch.yml`（或 Web 插件设置页）中填入 `indexDir` 并启用即可：

```yaml
- id: knowledge-local
  disabled: false
  config:
    indexDir: /absolute/path/to/index
    defaultRetrieval: bm25
    allowedRetrieval: [bm25]
    allowedRerank: false
```

启用后，`tool-knowledge` 会自动激活并向模型暴露 `knowledge_search` 工具。

## 4. 作为 MCP Server 接入（Claude Code / Codex / Cursor 等）

`zhichen-rag-local` 内置零依赖的 Model Context Protocol（MCP）stdio 服务端，直接暴露只读的 `knowledge_search` 工具：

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

如需启用 Dense / Hybrid 检索，改为 `--retrieval auto --model-cache-dir /absolute/path/to/model-cache`。也可通过 `import { createKnowledgeMcpHandler, startMcpStdioServer } from 'zhichen-rag-local/mcp'` 编程式集成。

## 许可证

MIT
