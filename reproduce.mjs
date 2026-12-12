import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const temp = await fs.mkdtemp(path.join(root, '.knolo-work-'));
const output = path.join(root, 'evidence');
const bin = (pkg, name) => path.join(root, 'node_modules', '@knolo', pkg, 'bin', name + '.mjs');
const box = bin('box', 'knolo-box');
const cli = bin('cli', 'knolo');
const server = bin('mcp', 'knolo-mcp');
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--write'));
const probes = [
  { name: 'identifier', query: 'leading zeros', marker: 'do not pad 42' },
  { name: 'controls', query: 'independent control totals', marker: '9007199254740992' },
  { name: 'quarantine', query: 'quarantine', marker: 'corrected full export' }
];
const readJson = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const writeJson = (file, value) => fs.writeFile(file, JSON.stringify(value, null, 2) + '\n');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function command(binary, ...params) {
  return execFileSync(process.execPath, [binary, ...params], {
    cwd: temp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000
  }).trim();
}

async function queryPack(config, stateRoot) {
  const proc = spawn(process.execPath, [server, '--config', config], {
    cwd: temp, stdio: ['pipe', 'pipe', 'inherit']
  });
  const done = once(proc, 'close');
  const lines = createInterface({ input: proc.stdout });
  const replies = lines[Symbol.asyncIterator]();
  const deadline = setTimeout(() => proc.kill(), 30000);
  let id = 0;
  const send = msg => proc.stdin.write(JSON.stringify({jsonrpc: '2.0', ...msg}) + '\n');
  async function request(method, params) {
    send({id: ++id, method, params});
    for (;;) {
      const line = await replies.next();
      assert.ok(!line.done, 'MCP process closed before its reply');
      const message = JSON.parse(line.value);
      if (message.id !== id) continue;
      assert.ok(!message.error, JSON.stringify(message.error));
      return message.result;
    }
  }
  async function tool(name, payload) {
    const result = await request('tools/call', {name, arguments: payload});
    assert.ok(!result.isError, JSON.stringify(result.content));
    return result.structuredContent;
  }
  try {
    const hello = await request('initialize', {
      protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: {name: 'tabular-handoff-example', version: '1.0.0'}
    });
    assert.equal(hello.serverInfo.name, 'knolo');
    send({method: 'notifications/initialized'});
    assert.equal((await tool('knolo_status', {})).mounts[0].stateRoot, stateRoot);
    assert.equal((await tool('knolo_verify', {imageId: 'skills'})).results[0].valid, true);
    const receipts = [];
    for (const p of probes) {
      const found = await tool('knolo_search', {query: p.query, imageIds: ['skills']});
      assert.ok(found.hits.length, p.query);
      const {imageId, objectId, stateRoot: hitRoot} = found.hits[0];
      assert.equal(hitRoot, stateRoot);
      const hit = await tool('knolo_get', {imageId, objectId, stateRoot});
      assert.ok(hit.content.toLowerCase().includes(p.marker), p.name);
      receipts.push({name: p.name, id: found.receipts[0].receiptId});
    }
    return receipts;
  } finally {
    proc.stdin.end();
    await done;
    clearTimeout(deadline);
    lines.close();
  }
}

try {
  // All source roots are explicit. Only the three redistributable notes are scanned.
  const publisher = path.join(temp, 'publisher');
  const built = path.join(temp, 'built');
  const exported = path.join(temp, 'export');
  const config = path.join(temp, 'box.json');
  const mount = path.join(temp, 'mount.json');
  const source = path.join(publisher, 'skills');
  await fs.cp(path.join(root, 'skills'), source, {recursive: true});
  await writeJson(config, {
    grokHome: publisher, output: built, agents: ['publisher'], agentId: 'publisher',
    scopes: {skills: {roots: [source]}, files: {roots: []}, memory: {roots: []}, transcripts: {roots: []}}
  });
  command(box, 'build', '--config', config);
  command(box, 'export', '--config', config, '--out', exported, '--license', 'Apache-2.0');
  const pins = (await readJson(path.join(built, 'pins.json'))).scopes;
  assert.deepEqual(Object.keys(pins), ['skills']);
  const {sha256, stateRoot} = pins.skills;
  const image = path.join(exported, 'skills.v5');
  const bytes = await fs.readFile(image);
  assert.equal(hash(bytes), sha256);
  const policy = path.join(built, 'policy.json');
  command(cli, 'mount', 'add', 'sha256:' + sha256, '--path', image, '--policy', policy,
    '--config', mount, '--id', 'skills', '--agent', 'receiver', '--audit-dir', path.join(temp, 'audit'));
  const receipts = await queryPack(mount, stateRoot);
  const stage = path.join(temp, 'public');
  await fs.mkdir(stage);
  await writeJson(path.join(stage, 'pin.json'), {sha256, stateRoot});
  await fs.copyFile(image, path.join(stage, 'skills.v5'));
  await fs.copyFile(policy, path.join(stage, 'policy.json'));
  const outputs = {};
  for (const {name, id} of receipts) {
    const receipt = path.join(stage, name + '.receipt.json');
    command(cli, 'receipt', 'export', id, '--config', mount, '--redact', '--out', receipt);
    outputs[name] = {
      verify: command(cli, 'receipt', 'verify', receipt, '--pack', image),
      cite: command(cli, 'receipt', 'cite', receipt, '--pack', image)
    };
    assert.ok((await readJson(receipt)).redacted.caller);
  }
  // The verifier must also reject a different image for the same receipt.
  const damaged = Buffer.from(bytes);
  damaged[damaged.length - 1] ^= 1;
  const other = path.join(temp, 'changed.v5');
  await fs.writeFile(other, damaged);
  assert.throws(() => command(cli, 'receipt', 'verify', path.join(stage, 'controls.receipt.json'),
    '--pack', other), err => Number.isInteger(err.status) && err.status > 0);
  await writeJson(path.join(stage, 'cli-output.json'), outputs);
  if (args[0] === '--write') {
    await fs.cp(stage, output, {recursive: true});
  } else {
    assert.deepEqual(await readJson(path.join(output, 'pin.json')), {sha256, stateRoot});
    const saved = path.join(output, 'skills.v5');
    assert.equal(hash(await fs.readFile(saved)), sha256);
    const savedOutputs = await readJson(path.join(output, 'cli-output.json'));
    for (const {name} of probes) {
      const receipt = path.join(output, name + '.receipt.json');
      for (const action of ['verify', 'cite']) {
        assert.equal(command(cli, 'receipt', action, receipt, '--pack', saved), savedOutputs[name][action]);
      }
    }
  }
  console.log(JSON.stringify({sha256, stateRoot, verifiedQueries: receipts.length, changedImageRejected: true}));
} finally {
  if (path.dirname(temp) !== root || !path.basename(temp).startsWith('.knolo-work-')) {
    throw new Error('Unexpected temporary directory');
  }
  await fs.rm(temp, {recursive: true, force: true});
}
