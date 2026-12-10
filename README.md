# 本地不可变 RAG 检索引擎（zhichen-rag-local）

中文 | [English](README.en.md)

`zhichen-rag-local` 是一款**无需远程向量数据库**的本地不可变 RAG 知识检索引擎：以单包多入口的形式，将离线模型准备、索引构建与哈希校验、本地混合检索，以及 **Node.js 独立库 / MCP Server / DeepSeek Harness（DSH）插件** 三种接入形态清晰分层解耦。

引擎底层集成 Node.js 原生 SQLite FTS5 BM25（`mixed-zh-en-v2` 中英混合词粒度分词 + 查询侧虚词过滤）、固定版本 BGE-M3 ONNX 向量、USearch HNSW、RRF 混合检索与可选 BGE 跨编码器重排，适合本地知识库、私有文档检索与 Coding Agent 上下文增强场景。

| 本仓直接提供 | 使用方负责补齐 |
| --- | --- |
| 离线模型下载与不可变索引构建 CLI、框架无关检索核心、零依赖 MCP stdio 服务端、隔离的 DeepSeek Harness（Cordis）插件适配层 | 原始语料清洗与 `corpus.jsonl` 准备、索引构建产物托管、具体 Agent 宿主或上层业务编排 |

## 快速开始

运行环境要求：**Node.js ≥ 22.20.0**。

### 1. 离线准备模型与构建索引（CLI）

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

# 校验索引文件 SHA-256 哈希与运行时 ICU 版本一致性
npx zhichen-rag-local verify --index ./index
```

如需构建 Dense / HNSW 向量索引，在 `index` 时传入 `--components bm25,dense`（如需重排，在 `prepare-models` 时增加 `--include-reranker`）。

### 2. 作为通用 Node.js / 其他 Agent Harness 的检索引擎使用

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

### 3. 作为 MCP Server 接入（Claude Code / Codex / Cursor 等）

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

### 4. 作为第三方插件安装到 DeepSeek Harness（DSH）

#### 从 npm 或本地包安装

```sh
# 从 npm 安装
dsh plugin --profile demo add zhichen-rag-local

# 或从本地源码打包安装
pnpm pack
dsh plugin --profile demo add ./zhichen-rag-local-0.1.0.tgz
```

> **原生依赖构建脚本授权（pnpm ≥ 10）**：`@huggingface/transformers`（`onnxruntime-node`、`protobufjs`）与 `usearch` 含安装脚本。在 DSH Web 插件页安装时可直接弹窗一键授权；若通过 CLI 安装，在 profile 的 `pnpm-workspace.yaml` 中添加 `allowBuilds: { onnxruntime-node: true, protobufjs: true, usearch: true }` 后重新执行 `dsh plugin add` 即可。

#### 通过第三方插件市场（`index.json`）上架

参考 [`market/index.example.json`](market/index.example.json)（替换为你的 GitHub / 主页链接与发布时间戳），托管在 HTTPS 或 Git 仓库后，在 DSH 插件「发现」页添加该索引地址即可供用户浏览并一键安装。

#### 在 DSH 中配置并启用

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

## 架构分层与多入口说明

采用**单包多入口 + 核心与适配层完全解耦**的设计，所有 `@deepseek-ai/*` 均为可选 `peerDependencies`：

| 导出路径 | 用途 | 是否依赖 DSH |
| --- | --- | --- |
| `zhichen-rag-local` | `LocalKnowledgeEngine`、`buildKnowledgeIndex`、`verifyKnowledgeIndex`、`prepareLocalModels`、BM25 分词器、宿主无关工具投影与安全渲染 | 无 |
| `zhichen-rag-local/bin` | 离线 CLI（`prepare-models`、`index`、`verify`、`mcp`） | 无 |
| `zhichen-rag-local/mcp` | 零依赖 MCP stdio Server（暴露 `knowledge_search`） | 无 |
| `zhichen-rag-local/dsh` | DSH Cordis 适配层统一导出 | 可选 peer |
| `zhichen-rag-local/dsh/knowledge` | Cordis `ctx.knowledge` 抽象服务 | 可选 peer |
| `zhichen-rag-local/dsh/provider` | 封装 `LocalKnowledgeEngine` 的 Cordis 提供方 | 可选 peer |
| `zhichen-rag-local/dsh/tool` | 注册 `knowledge_search` 的 Cordis 工具插件 | 可选 peer |

## 仓库目录

| 目录 / 文件 | 职责 |
| --- | --- |
| `src/` | 检索引擎核心、离线索引与校验 CLI、MCP 服务端及 DSH Cordis 适配层源码 |
| `tests/` | Vitest 单元与集成测试 |
| `docs/` | 详细配置与进阶使用说明（中/英） |
| `locale/` | 多语言界面与工具文案 |
| `market/` | DSH 第三方插件市场索引示例 |
| `cordis.patch.yml` | DSH 组合包（bundle）默认挂载声明 |

## 文档入口

- [详细使用与配置说明（中文）](docs/DETAIL.zh.md)
- [Detailed Documentation (English)](docs/DETAIL.md)
- [English README](README.en.md)

## 许可证

本仓库采用 [MIT License](LICENSE)。
