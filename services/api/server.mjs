import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
const MODEL = 'qwen3:4b-instruct-2507-q4_K_M';
// Preserve the desktop's bounded extractive-reading contract. Do not accept
// arbitrary client grammars or schema references at the model boundary.
function approvedStreamFormat(value) {
  if (value === undefined || value === 'json') return value;
  const count = value?.properties?.evidenceIndex?.maximum;
  if (!Number.isInteger(count) || count < 1 || count > 128) throw Error('invalid_format');
  const schema = {type:'object',properties:{
    decision:{type:'string',enum:['unknown','supported']},
    evidenceIndex:{type:'integer',minimum:0,maximum:count},
    linkIndex:{type:'integer',minimum:0,maximum:count},
    text:{type:'string',maxLength:100}
  },required:['decision','evidenceIndex','linkIndex','text'],additionalProperties:false};
  const canonical = x => Array.isArray(x) ? x.map(canonical) : x && typeof x === 'object'
    ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])) : x;
  if (JSON.stringify(canonical(value)) !== JSON.stringify(canonical(schema))) throw Error('invalid_format');
  return schema;
}
export function createApi({ upstream = 'http://127.0.0.1:11434', timeoutMs = 180000, fetchImpl = fetch, cpuOnly = false } = {}) {
  let busy = false;
  const server = http.createServer(async (req, res) => {
    const json = (status, value) => { if (!res.headersSent) res.writeHead(status, {'content-type':'application/json'}); res.end(JSON.stringify(value)); };
    if (req.method === 'GET' && req.url === '/health') return json(200, {ok:true, service:'marchrabbit-api', busy});
    if (req.method !== 'POST' || req.url !== '/v1/chat') return json(404, {error:'not_found'});
    // No browser CORS or ambient browser access. Local desktop main is the client.
    if (req.headers.origin || req.headers['content-type']?.split(';')[0] !== 'application/json') return json(403, {error:'invalid_client'});
    if (busy) return json(429, {error:'busy_retry_later'});
    const controller = new AbortController();
    const timer = setTimeout(() => { controller.abort(); if (!req.complete) req.destroy(); }, timeoutMs);
    res.on('close', () => { if (!res.writableFinished) controller.abort(); });
    req.on('aborted', () => controller.abort());
    busy = true;
    const id = randomUUID(); let result = 'failed';
    try {
      let bytes = 0; const chunks = [];
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 131072) { json(413,{error:'request_too_large'}); return; } chunks.push(chunk); }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(400,{error:'invalid_json'}); }
      const messages = input?.messages;
      if (!input || input.model !== MODEL || !Array.isArray(messages) || messages.length < 1 || messages.length > 24 ||
          messages.some(m => !m || !['system','user','assistant'].includes(m.role) || typeof m.content !== 'string' || m.content.length > 32000 || Object.keys(m).some(k=>!['role','content'].includes(k))) ||
          ![true,false].includes(input.stream) || !Number.isInteger(input.options?.num_predict) || input.options.num_predict < 1 || input.options.num_predict > 768 ||
          ![undefined,'2m','10m'].includes(input.keep_alive)) return json(400,{error:'invalid_request'});
      // Rebuild the upstream request; clients cannot select paths, URLs, tools, GPU options or models.
      const body = {model:MODEL, messages, stream:input.stream, think:false, keep_alive:input.keep_alive ?? '2m',
        options:{num_ctx:4096,num_predict:input.options.num_predict,num_thread:4,num_batch:128,temperature:0,seed:42}};
      // Only the operator can select the dedicated CPU demo profile.
      if (cpuOnly) Object.assign(body.options, {num_gpu:0, num_thread:3});
      if (input.stream) {
        try { const format=approvedStreamFormat(input.format);if(format!==undefined)body.format=format; }
        catch { return json(400,{error:'invalid_format'}); }
      }
      if (!input.stream) body.format = {type:'object',properties:{keyLines:{type:'array',items:{type:'integer'},maxItems:6}},required:['keyLines'],additionalProperties:false};
      const response = await fetchImpl(new URL('/api/chat', upstream), {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body), signal:controller.signal});
      if (!response.ok || !response.body) return json(response.status === 404 ? 404 : 502,{error:'model_unavailable'});
      res.writeHead(200, {'content-type':input.stream ? 'application/x-ndjson' : 'application/json','x-request-id':id,'cache-control':'no-store'});
      let outputBytes = 0;
      for await (const chunk of response.body) {
        outputBytes += chunk.length; if (outputBytes > 1048576) throw Error('response_too_large');
        if (!res.write(chunk)) await once(res,'drain',{signal:controller.signal});
      }
      res.end(); result = 'completed';
    } catch {
      result = controller.signal.aborted ? 'cancelled_or_timeout' : 'failed';
      controller.abort();
      if (!res.destroyed) { if (res.headersSent) res.destroy(); else json(502,{error:'upstream_failed'}); }
    } finally {
      clearTimeout(timer); busy = false;
      console.log(JSON.stringify({requestId:id,result})); // Never log prompts or responses.
    }
  });
  server.requestTimeout = 200000;
  server.headersTimeout = 10000;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createApi({upstream:process.env.MR_OLLAMA_URL || 'http://127.0.0.1:11434',cpuOnly:process.env.MR_CPU_ONLY==='1'});
  server.listen(Number(process.env.PORT || 17840),process.env.HOST || '127.0.0.1',()=>console.log('MarchRabbit API ready'));
  for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(()=>process.exit(0)));
}
