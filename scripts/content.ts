// Validate and upload game content.
//   npm run content:check [-- file]                 validate, list prompt ids, print the commitment hash
//   npm run content:check -- --show [file]          also print prompt text (spoilers!)
//   npm run content:upload -- [--url U] [--room R] [file]
// The file defaults to content/fg.private.ts. The upload asks for the admin PIN
// without echoing it (or reads FG_ADMIN_PIN, handy for local dev).
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { contentHash, ringOfFireAt, validateContent, type Content } from '@fgrillion/shared';

const DEFAULT_URL = 'https://fgrillion.mtimm2525.workers.dev';

function parseArgs(argv: string[]) {
  const opts = { url: DEFAULT_URL, room: 'fg', show: false, file: 'content/fg.private.ts' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') opts.url = argv[++i] ?? opts.url;
    else if (a === '--room') opts.room = argv[++i] ?? opts.room;
    else if (a === '--show') opts.show = true;
    else if (a) opts.file = a;
  }
  return opts;
}

async function load(file: string): Promise<Content> {
  let mod: { default?: unknown };
  try {
    mod = (await import(pathToFileURL(resolve(file)).href)) as { default?: unknown };
  } catch (err) {
    console.error(`Could not load ${file}: ${(err as Error).message}`);
    console.error('Start from content/example.ts: copy it to content/fg.private.ts and edit.');
    process.exit(1);
  }
  const result = validateContent(mod.default);
  if (!result.ok) {
    console.error(`${file} is invalid:`);
    for (const e of result.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  return result.content;
}

function askHidden(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  let prompted = false;
  out._writeToOutput = (s) => {
    if (!prompted) {
      out.output.write(s);
      prompted = true;
    }
  };
  return new Promise((done) =>
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      done(answer.trim());
    }),
  );
}

const [command = 'check', ...rest] = process.argv.slice(2);
const opts = parseArgs(rest);
const content = await load(opts.file);
const sha256 = await contentHash(content);

console.log(
  `${opts.file}: valid, ${content.prompts.length} prompts, Ring of Fire at ${content.depth.ringOfFire} of max ` +
    `(${[9, 12, 15].map((n) => `${ringOfFireAt(content, n)} pts with ${n} players`).join(', ')})`,
);
for (const [i, p] of content.prompts.entries()) {
  const extras = [
    `${p.timeLimitSec}s`,
    p.multiplier !== 1 && `x${p.multiplier}`,
    p.onlyListed ? `${p.aliases.length} valid answers` : `${p.aliases.length} alias groups`,
    `${p.overrides.length} overrides`,
  ].filter(Boolean);
  console.log(`  ${i + 1}. ${p.id} (${extras.join(', ')})${opts.show ? `\n     ${p.text}` : ''}`);
}
const open = content.prompts.filter((p) => !p.onlyListed).map((p) => p.id);
if (open.length) console.log(`Note: any answer scores on ${open.join(', ')} (no onlyListed answer list).`);
console.log(`Commitment (sha256): ${sha256}`);

if (command === 'upload') {
  const pin = process.env.FG_ADMIN_PIN || (await askHidden('Admin PIN: '));
  const url = `${opts.url.replace(/\/$/, '')}/api/rooms/${encodeURIComponent(opts.room)}/content`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${pin}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(content),
  });
  const body = (await res.json().catch(() => ({}))) as {
    sha256?: string;
    error?: string;
    details?: string[];
  };
  if (!res.ok) {
    console.error(`Upload failed (${res.status}): ${body.error ?? 'unknown error'}`);
    for (const d of body.details ?? []) console.error(`  - ${d}`);
    process.exit(1);
  }
  if (body.sha256 !== sha256) {
    console.error(
      `Uploaded, but the server's hash ${body.sha256} doesn't match ours. Don't post the commitment yet.`,
    );
    process.exit(1);
  }
  console.log(`Uploaded to room "${opts.room}" at ${opts.url}; the server's hash matches.`);
} else if (command !== 'check') {
  console.error(`Unknown command "${command}". Use check or upload.`);
  process.exit(1);
}
