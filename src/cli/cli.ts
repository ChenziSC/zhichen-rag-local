/** Command dispatcher for the `zhichen-rag-local` executable. */

import { runIndex } from './index.ts'
import { runMcp } from './mcp.ts'
import { type CliInput, type CliOutput } from './options.ts'
import { runPrepareModels } from './prepare-models.ts'
import { runVerify } from './verify.ts'

const HELP = `Usage: zhichen-rag-local <command> [options]

Commands:
  prepare-models  Populate the local tokenizer, Dense model, and optional reranker cache
  index           Build an immutable local index from a Generic JSONL corpus
  verify          Recompute and validate every index payload hash
  mcp             Start a Model Context Protocol (MCP) stdio server exposing knowledge_search`

/**
 * Execute the CLI and return its process exit code.
 * @param argv - arguments after the executable name.
 * @param stdout - destination for help and successful summaries.
 * @param stderr - destination for validation and execution failures.
 * @param stdin - source for interactive Dense index selection or MCP stdio framing.
 * @returns zero on success or two for invalid or failed commands.
 */
export async function runCli(
  argv: readonly string[],
  stdout: CliOutput,
  stderr: CliOutput,
  stdin: CliInput = process.stdin,
): Promise<number> {
  try {
    if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
      stdout.write(`${HELP}\n`)
      return 0
    }
    const [command, ...options] = argv
    if (command === 'prepare-models') return await runPrepareModels(options, stdout)
    if (command === 'index') return await runIndex(options, stdin, stdout, stderr)
    if (command === 'verify') return await runVerify(options, stdout)
    if (command === 'mcp') return await runMcp(options, stdin, stdout)
    stderr.write(`zhichen-rag-local: unknown command "${command}"\n`)
    return 2
  } catch (error) {
    stderr.write(`zhichen-rag-local: ${error instanceof Error ? error.message : String(error)}\n`)
    return 2
  }
}
