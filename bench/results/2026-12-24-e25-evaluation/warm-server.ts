/** E25 part D: loadout's own server plus one tool that answers the prompt hook, so no process starts per prompt. A probe, not a design. */
import { join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { jevBaseUrl, loadConfig, paths, resolveApiKey } from '../../../src/config.js';
import { libraryEmbeddings } from '../../../src/embed.js';
import { hookOutput, promptContext } from '../../../src/hook.js';
import { jevClient } from '../../../src/jev.js';
import { scanLibrary } from '../../../src/library.js';
import { createServer } from '../../../src/mcp.js';
import { repoSignals } from '../../../src/repo.js';

const config = loadConfig();
const library = scanLibrary(paths.library(), { cache: true });
const client = jevClient({ apiKey: resolveApiKey(config)!, baseUrl: jevBaseUrl(config), model: config.jev.model, timeoutMs: 8_000, retries: 0 });
const embeddings = libraryEmbeddings(library, paths.embeddings());
const { server } = createServer({ library, config, client, embeddings, toolIndex: paths.index(), repo: repoSignals(process.cwd()) });
server.registerTool('route_prompt', { description: 'Internal: called by the prompt hook. Do not call it.', inputSchema: { prompt: z.string(), session_id: z.string().optional(), cwd: z.string().optional() } },
  async ({ prompt, session_id, cwd }) => {
    const context = await promptContext({ prompt, session_id, cwd }, { library, config, client, embeddings: await embeddings, repo: repoSignals(cwd ?? process.cwd()), stateDir: join(paths.sessions(), 'hook-warm') });
    return { content: [{ type: 'text' as const, text: context ? hookOutput(context) : '{}' }] };
  });
await server.connect(new StdioServerTransport());
