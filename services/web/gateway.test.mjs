import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createGateway, prepare, excerpt} from './gateway.mjs';

test('대화 이력은 질문과 응답 두 쌍까지 전달한다',()=>{
  const {body}=prepare({mode:'chat',text:'다시 설명해 줘',history:['질문','답변']});
  assert.deepEqual(body.messages.map(m=>m.role),['system','user','assistant','user']);
  assert.equal(body.stream,true);
  assert.throws(()=>prepare({mode:'chat',text:'질문',history:['답변만']}));
  assert.throws(()=>prepare({mode:'chat',text:'질문',model:'other'}));
  assert.throws(()=>prepare({mode:'chat',text:'가'.repeat(501)}));
});
test('문서의 줄 번호, 공백과 숫자를 보존하고 없는 줄은 거부한다',()=>{
  const {documentLines,body}=prepare({mode:'document',text:'# 제목\r\n\r\n  수량 17개  \r\n가격 300원'});
  assert.equal(body.stream,false);
  assert.deepEqual(excerpt(documentLines,'{"keyLines":[4,3,3]}'),[{line:3,text:'  수량 17개  '},{line:4,text:'가격 300원'}]);
  assert.throws(()=>excerpt(documentLines,'{"keyLines":[2]}'));
  assert.throws(()=>prepare({mode:'document',text:'가\n'.repeat(60)}));
  assert.throws(()=>prepare({mode:'document',text:'가'.repeat(1401)}));
});
async function fixture(t,fetchImpl) {
  const origins=[],code=randomBytes(16).toString('hex');
  const server=createGateway({code,origins,fetchImpl});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close(); server.closeAllConnections();});
  const base='http://127.0.0.1:'+server.address().port;
  origins.push(base);
  const send=(path,body,headers={},signal)=>fetch(base+path,{method:'POST',signal,
    headers:{'content-type':'application/json','x-demo-code':code,origin:base,...headers},body:JSON.stringify(body)});
  return {base,send};
}
test('접속 코드와 출처를 검사하고 공개 파일 목록을 제한한다',async t=>{
  const {base,send}=await fixture(t,async()=>Response.json({service:'marchrabbit-api'}));
  assert.equal((await fetch(base+'/')).status,200);
  assert.equal((await fetch(base+'/gateway.mjs')).status,404);
  assert.equal((await send('/enter',{}, {'x-demo-code':''})).status,401);
  assert.equal((await send('/ask',{}, {origin:'https://example.com'})).status,403);
  assert.equal((await send('/enter',{})).status,200);
});
test('대화 내용만 스트리밍하고 API 부가 정보는 제거한다',async t=>{
  const {send}=await fixture(t,async()=>new Response('{"message":{"content":"안녕"},"model":"internal"}\n{"done":true}\n'));
  const r=await send('/ask',{mode:'chat',text:'인사'});
  assert.equal(await r.text(),'{"text":"안녕"}\n{"done":true}\n');
});
test('중복 요청을 차단하고 브라우저의 중단을 모델 서버에 전달한다',{timeout:5000},async t=>{
  const started=Promise.withResolvers(),cancelled=Promise.withResolvers();
  const {send}=await fixture(t,async(_,opts)=>new Promise((_,reject)=>{
    opts.signal.addEventListener('abort',()=>{cancelled.resolve();reject(new Error('stop'));});
    started.resolve();
  }));
  const controller=new AbortController(), question={mode:'chat',text:'질문'};
  const pending=send('/ask',question,{},controller.signal);
  await started.promise;
  assert.equal((await send('/ask',question)).status,429);
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await cancelled.promise;
});
