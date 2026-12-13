import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createGateway } from './gateway.mjs';

const root = process.env.MR_DEMO_HOME || 'D:/MarchRabbit';
const dir = join(root, 'app-data', 'capstone-demo');
const info = join(dir, '접속안내.txt');
const control = join(dir, 'stop');
const local = 'http://127.0.0.1:17841';
const origins = [local];
const code = randomBytes(15).toString('base64url');
const publish = process.argv.includes('--public');
const end = Date.parse('2026-12-15T18:00:00+09:00');
const slots = [14,15].map(d => Date.parse('2026-12-' + d + 'T10:00:00+09:00'));
let trialUntil = 0;
function available() {
  const now = Date.now();
  return now < end && (now < trialUntil || slots.some(t => now >= t && now < t + 8*3600_000));
}
mkdirSync(dir,{recursive:true});
if (process.argv.includes('--stop')) {
  writeFileSync(control,'stop');
  process.exit(0);
}
let tunnel, model, stopped = false, bound = false;
const server = createGateway({code,origins,available});
const time = ms => new Date(ms).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
function record(status, ready = false) {
  const lines = ['3월토끼 · 작은 작업실', status, '갱신  ' + time(Date.now())];
  if (ready) {
    lines.push('이 PC  ' + local);
    if (origins[1]) lines.push('외부  ' + origins[1], '포트  443 (HTTPS)',
      '접속 시험 종료  ' + time(Math.min(end,trialUntil)) + ' KST',
      '시연  2026년 12월 14일과 15일 각각 10:00~18:00 KST',
      'PC와 Docker Desktop을 켜 두세요. 재시작하면 주소와 접속 코드가 바뀝니다.');
    lines.push('', '접속 코드  ' + code, '이 파일은 저장소에 올리지 마세요.');
  }
  writeFileSync(info, '\ufeff' + lines.join('\r\n') + '\r\n', {mode:0o600});
}
function shutdown(status,exitCode=0) {
  if (stopped) return;
  stopped = true;
  tunnel?.kill();
  model?.kill();
  server.close();
  server.closeAllConnections();
  if (bound) record(status);
  console.log(status);
  process.exit(exitCode);
}
function start(name,args,env,pipe = false) {
  const child = spawn(join(root, 'runtime', name, name + '.exe'),args,{
    windowsHide:true, env, stdio:pipe ? ['ignore','pipe','pipe'] : 'ignore'
  });
  return child;
}
function openTunnel() {
  let pending = '';
  function offline() {
    if (stopped || !tunnel) return;
    origins.length = 1;
    const last = tunnel;
    tunnel = null;
    last.kill();
    record('외부 연결이 끊겼습니다. 로컬 접속만 가능합니다.',true);
  }
  tunnel = start('cloudflared',['tunnel','--no-autoupdate','--protocol','http2','--url',local],
    {...process.env, TEMP:join(root,'cache'),TMP:join(root,'cache')},true);
  tunnel.once('error',offline);
  tunnel.once('exit',offline);
  const timer = setTimeout(offline, 75000);
  function inspect(chunk) {
    if (!tunnel || origins[1]) return;
    pending = (pending + chunk.toString()).slice(-8000);
    const url = pending.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
    if (url && pending.includes('Registered tunnel connection')) {
      clearTimeout(timer);
      origins.push(url);
      trialUntil = Date.now()+3600_000;
      record('외부 연결 중 · 접속 코드를 별도로 전달하세요.',true);
      console.log(url);
    }
  }
  tunnel.stderr.on('data',inspect);
  tunnel.stdout.on('data',inspect);
}
async function main() {
  // Bind first so a second launch cannot replace an active session's credentials.
  server.listen(17841,'127.0.0.1');
  await once(server,'listening');
  bound = true;
  if (existsSync(control)) unlinkSync(control);
  record('전용 모델과 API를 준비 중입니다.');
  const probe = createServer().listen(17843,'127.0.0.1');
  await once(probe,'listening');
  await new Promise(resolve=>probe.close(resolve));
  execFileSync('docker',['compose','-f','compose.yaml','up','--build','-d','--wait'],{
    cwd: import.meta.dirname, windowsHide:true, stdio:'ignore', timeout:120000
  });
  const cache = join(root,'cache');
  mkdirSync(cache,{recursive:true});
  model = start('ollama',['serve'],{
    ...process.env, OLLAMA_HOST:'127.0.0.1:17843', OLLAMA_MODELS:join(root,'models','ollama'),
    OLLAMA_NO_CLOUD:'1', OLLAMA_NUM_PARALLEL:'1', OLLAMA_MAX_LOADED_MODELS:'1',
    CUDA_VISIBLE_DEVICES:'-1', OLLAMA_VULKAN:'0', TEMP:cache, TMP:cache
  });
  model.once('error',()=>shutdown('시연용 Ollama를 실행하지 못했습니다.',1));
  model.once('exit',()=>shutdown('시연용 Ollama가 종료되었습니다.',1));
  setInterval(()=>{
    if (existsSync(control)) shutdown('작업실을 종료했습니다.');
    if (publish && Date.now()>=end) shutdown('시연 기간이 종료되었습니다.');
  },1000);
  for (let attempt=0; attempt<80; attempt++) {
    const tags = await fetch('http://127.0.0.1:17843/api/tags',{signal:AbortSignal.timeout(1500)})
      .then(r=>r.json()).catch(()=>null);
    if (tags?.models?.some(m=>m.name==='qwen3:4b-instruct-2507-q4_K_M')) {
      record(publish?'외부 주소를 준비 중입니다.':'로컬 작업실이 열렸습니다.',true);
      console.log(local);
      if (publish && Date.now()<end) openTunnel();
      return;
    }
    await sleep(1000);
  }
  shutdown('시연용 Qwen3 4B 모델을 찾지 못했습니다.',1);
}
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>shutdown('작업실을 종료했습니다.'));
main().catch(err=>shutdown(err.code==='EADDRINUSE'?'시연 포트가 이미 사용 중입니다.':'Docker Desktop과 시연 서버 실행 환경을 확인해 주세요.',1));
