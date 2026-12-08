import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'cli/bin': 'src/cli/bin.ts',
    'adapters/dsh/index': 'src/adapters/dsh/index.ts',
    'adapters/dsh/knowledge': 'src/adapters/dsh/knowledge.ts',
    'adapters/dsh/provider': 'src/adapters/dsh/provider.ts',
    'adapters/dsh/tool': 'src/adapters/dsh/tool.ts',
    'adapters/mcp/index': 'src/adapters/mcp/index.ts',
  },
  format: 'esm',
  fixedExtension: false,
  platform: 'node',
  target: 'node22',
  outDir: 'lib',
  dts: false,
  sourcemap: true,
  clean: false,
  deps: {
    neverBundle: [
      /^node:/,
      '@huggingface/transformers',
      'usearch',
      /^@deepseek-ai\//,
    ],
  },
})
