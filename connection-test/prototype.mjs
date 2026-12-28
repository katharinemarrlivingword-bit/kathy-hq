/**
 * Local-only Tiny connector proof of concept. Synthetic fixtures, in-memory
 * storage and test credentials only. Never deploy this HTTP listener remotely.
 */
import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const SAMPLE_TASKS = Object.freeze([
  Object.freeze({ id: 'demo-task-1', title: 'Review sample property report', status: 'open', section: 'inbox' }),
  Object.freeze({ id: 'demo-task-2', title: 'Choose a sample weekend activity', status: 'open', section: 'inbox' }),
]);
const SAMPLE_ITEMS = Object.freeze({
  'demo-follow-up': 'Follow up on the sample property report',
  'demo-personal': 'Review the sample weekend activity',
});
const empty = { type: 'object', properties: {}, additionalProperties: false };
const schema = (field, property) => ({
  type: 'object', properties: { [field]: property }, required: [field], additionalProperties: false,
});
const TOOLS = [
  { name: 'search_sample_tasks', description: 'Search synthetic tasks only, never actual Tiny data.',
    inputSchema: schema('query', { type: 'string', minLength: 1, maxLength: 100 }),
    annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'read_sample_task', description: 'Read one synthetic task by ID.',
    inputSchema: schema('id', { type: 'string', enum: SAMPLE_TASKS.map(t => t.id) }),
    annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'add_sample_inbox_item', description: 'Add a fixed synthetic item to the isolated test inbox. This does not create a real task.',
    inputSchema: schema('sampleId', { type: 'string', enum: Object.keys(SAMPLE_ITEMS) }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'list_sample_inbox', description: 'Read the synthetic test inbox and verify saved items.',
    inputSchema: empty, annotations: { readOnlyHint: true, openWorldHint: false } },
];
const supportedVersions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const digest = value => createHash('sha256').update(value, 'utf8').digest();
const own = (value, key) => Object.hasOwn(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyField = (args, field) => object(args) && Object.keys(args).length === 1 && own(args, field);
const validToken = /^[a-f0-9]{64}$/;
const MAX_BODY_BYTES = 8192;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}
function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}
function toolResult(result) {
  return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
}

/** Credentials are supplied by the test harness, never by a tool argument. */
export function createPrototype(credentials) {
  const identities = ['Nova', 'Roxy'].map(actor => {
    const token = credentials?.[actor];
    if (typeof token !== 'string' || !validToken.test(token)) throw new Error('Distinct random test credentials are required.');
    return { actor, hash: digest(token) };
  });
  if (timingSafeEqual(identities[0].hash, identities[1].hash)) throw new Error('Test identities must not share credentials.');
  const inbox = new Map();

  function actorFor(authorization) {
    if (typeof authorization !== 'string' || !/^Bearer [a-f0-9]{64}$/.test(authorization)) return null;
    const candidate = digest(authorization.slice(7));
    let actor = null;
    for (const entry of identities) {
      if (timingSafeEqual(candidate, entry.hash)) actor = entry.actor;
    }
    return actor;
  }
  function dispatch(actor, request) {
    if (!object(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string' ||
      (own(request, 'id') && typeof request.id !== 'string' && !Number.isSafeInteger(request.id))) {
      return rpcError(null, -32600, 'Invalid request');
    }
    const { id, method, params = {} } = request;
    if (!own(request, 'id')) return null; // notifications never mutate data
    if (!object(params)) return rpcError(id, -32602, 'Invalid parameters');
    if (method === 'initialize') {
      if (typeof params.protocolVersion !== 'string') return rpcError(id, -32602, 'Protocol version required');
      const protocolVersion = supportedVersions.includes(params.protocolVersion) ? params.protocolVersion : supportedVersions[0];
      return rpcResult(id, { protocolVersion, capabilities: { tools: {} },
        serverInfo: { name: 'tiny-connection-test-local', version: '0.1.0' } });
    }
    if (method === 'ping') return rpcResult(id, {});
    if (method === 'tools/list') return rpcResult(id, { tools: TOOLS });
    if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
    const { name, arguments: args = {} } = params;
    const invalid = () => rpcError(id, -32602, 'Use only the declared synthetic test arguments');
    if (!object(args) || Object.keys(params).some(k => k !== 'name' && k !== 'arguments')) return invalid();

    let result;
    switch (name) {
      case 'search_sample_tasks': {
        if (!onlyField(args, 'query') || typeof args.query !== 'string' || !args.query.trim() || args.query.length > 100) return invalid();
        const q = args.query.trim().toLowerCase();
        result = { syntheticOnly: true, tasks: SAMPLE_TASKS.filter(t => t.title.toLowerCase().includes(q)) };
        break;
      }
      case 'read_sample_task': {
        if (!onlyField(args, 'id')) return invalid();
        const task = SAMPLE_TASKS.find(t => t.id === args.id);
        if (!task) return invalid();
        result = { syntheticOnly: true, task };
        break;
      }
      case 'add_sample_inbox_item': {
        if (!onlyField(args, 'sampleId') || typeof args.sampleId !== 'string' || !own(SAMPLE_ITEMS, args.sampleId)) return invalid();
        const key = args.sampleId;
        const existing = inbox.get(key);
        if (existing) {
          result = { syntheticOnly: true, status: 'duplicate', item: existing };
        } else {
          // No await between lookup and insert. A single-process proof only;
          // the remote adapter must use an atomic persistent uniqueness constraint.
          const item = Object.freeze({ id: 'test-' + key, title: SAMPLE_ITEMS[key], section: 'inbox',
            created: Date.now(), submittedBy: actor, syntheticOnly: true });
          inbox.set(key, item);
          result = { syntheticOnly: true, status: 'created', item };
        }
        break;
      }
      case 'list_sample_inbox':
        if (Object.keys(args).length) return invalid();
        result = { syntheticOnly: true, items: [...inbox.values()] };
        break;
      default: return rpcError(id, -32602, 'Unknown or disabled tool');
    }
    return rpcResult(id, toolResult(result));
  }

  function send(res, status, value, extra = {}) {
    res.writeHead(status, { ...headers, ...(value === null ? {} : { 'Content-Type': 'application/json' }), ...extra });
    res.end(value === null ? undefined : JSON.stringify(value));
  }

  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address()?.port;
    // Reject DNS rebinding and browser-origin cross-site requests.
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host)) {
      return send(res, 403, { error: 'Local test only' });
    }
    if (req.url !== '/mcp') return send(res, 404, { error: 'Not found' });
    const actor = actorFor(req.headers.authorization);
    if (!actor) return send(res, 401, { error: 'Test credential required' }, { 'WWW-Authenticate': 'Bearer' });
    if (req.method !== 'POST') return send(res, 405, { error: 'POST required' }, { Allow: 'POST' });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON required' });
    if (req.headers['mcp-protocol-version'] && !supportedVersions.includes(req.headers['mcp-protocol-version'])) {
      return send(res, 400, { error: 'Unsupported protocol version' });
    }
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) {
      req.resume();
      return send(res, 413, { error: 'Request too large' });
    }
    try {
      const pieces = [];
      let size = 0;
      for await (const piece of req) {
        size += piece.length;
        if (size > MAX_BODY_BYTES) {
          // Close the connection instead of continuing to buffer an unbounded stream.
          res.writeHead(413, { ...headers, Connection: 'close' });
          res.end();
          return;
        }
        pieces.push(piece);
      }
      let parsed;
      try { parsed = JSON.parse(Buffer.concat(pieces).toString('utf8')); }
      catch { return send(res, 400, rpcError(null, -32700, 'Parse error')); }
      const result = dispatch(actor, parsed);
      return result === null ? send(res, 202, null) : send(res, 200, result);
    } catch {
      if (!res.headersSent) send(res, 500, rpcError(null, -32603, 'Test server error'));
    }
  });
  server.requestTimeout = 5000;
  server.headersTimeout = 5000;
  return server;
}

// Used only by the automated local test; credentials are ephemeral and not logged.
export function makeTestCredentials() {
  return { Nova: randomBytes(32).toString('hex'), Roxy: randomBytes(32).toString('hex') };
}

export async function startLocalPrototype(credentials) {
  const server = createPrototype(credentials);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/mcp' };
}
