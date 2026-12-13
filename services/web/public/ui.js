(function () {
  'use strict';
  const SAMPLE_TEXT = [
    '교내 전시 준비 회의록',
    '전시는 12월 15일 학생회관 2층에서 진행한다.',
    '담당자: 지우 — 포스터 디자인과 출력 준비를 맡는다.',
    '포스터 초안 제출 기한은 12월 13일 오후 6시이다.',
    '홍보물 예산은 75,000원이며 포스터 인쇄에 사용한다.',
    '일정 변경: 포스터 최종 제출 기한은 12월 14일 오후 5시로 확정한다.',
    '준비물은 작품 안내 카드와 테이블보이다.'
  ].join('\n');

  function validateDocument(input) {
    const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const chars = Array.from(text).length;
    const lines = text.split('\n').length;
    const bytes = new TextEncoder().encode(text).length;
    let error = '';

    if (!text.trim()) {
      error = '문서를 붙여 넣거나 “회의록 예시 불러오기”를 눌러 주세요.';
    } else if (chars > 1400) {
      error = '문서는 최대 1,400자까지 읽을 수 있어요. 지금은 ' + chars.toLocaleString('ko-KR') + '자예요.';
    } else if (lines > 60) {
      error = '문서는 빈 줄을 포함해 최대 60줄까지 읽을 수 있어요. 지금은 ' + lines + '줄이에요.';
    } else if (bytes > 6000) {
      error = '문서는 UTF-8 기준 최대 6,000바이트까지 읽을 수 있어요.';
    }

    return { ok: !error, error, chars, lines, bytes, text };
  }


  const $ = id => document.getElementById(id);
  let code = '';
  async function post(path, body, signal) {
    const response = await fetch(path, {
      method: 'POST', headers: {'content-type':'application/json','x-demo-code':code},
      body: JSON.stringify(body), signal, redirect:'error', credentials:'omit'
    });
    if (!response.ok) {
      const data = await response.json().catch(()=>({}));
      throw Error(data.error || '시연 서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.');
    }
    return response;
  }

  async function streamChat(text, history, signal, onText) {
    const res = await post('/ask',{mode:'chat', text, history},signal);
    let pending='', done=false, truncated=false, answer='';
    for await (const block of res.body.pipeThrough(new TextDecoderStream())) {
      const rows=(pending+block).split('\n');
      pending=rows.pop();
      for (const row of rows) {
        if (!row.trim()) continue;
        const item=JSON.parse(row);
        if (item.error) throw Error(item.error);
        if (item.done) done=true;
        if (item.truncated) truncated=true;
        if (item.text) { answer+=item.text; onText(answer); }
      }
    }
    if (!done || pending.trim() || !answer.trim()) throw Error('응답이 완성되지 않았어요. 다시 시도해 주세요.');
    return {answer,truncated};
  }

  // Labels describe the selected source text only. The model selects all line numbers.
  function describeLine(text) {
    if (/최종|변경|정정/.test(text) && /기한|마감|까지/.test(text)) return '최종 기한';
    if (/예산|금액|비용|[0-9]원/.test(text)) return '금액';
    if (/담당|맡|책임자/.test(text)) return '담당 · 할 일';
    if (/기한|마감|까지/.test(text)) return '기한';
    return '핵심 문장';
  }
  async function extractDocument(text, signal) {
    const response=await post('/ask',{mode:'document',text},signal);
    const {points}=await response.json();
    const lines=text.split('\n');
    if (!Array.isArray(points) || points.length>3) throw Error('발췌 결과를 확인할 수 없어요.');
    return points.map(point=>{
      const number=point.line;
      if (!Number.isInteger(number) || number<1 || number>lines.length || lines[number-1]!==point.text) {
        throw Error('원문과 맞지 않는 문장이 있어요. 다시 시도해 주세요.');
      }
      return {number,text:point.text,label:describeLine(point.text)};
    });
  }

  // Keep the access code in this document's memory only. It never goes in a URL.
  function login(enter) {
    const rabbit=window.RabbitMascot.mount($('entryRabbit'), {mood:'welcome',interactive:true});
    const button=$('login').querySelector('button');
    $('login').addEventListener('submit', async event=>{
      event.preventDefault();
      if (button.disabled) return;
      const value=$('code').value.trim();
      $('authError').textContent='';
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(value)) {
        rabbit.setMood('confused'); $('authError').textContent='접속 코드를 확인해 주세요.'; return;
      }
      code=value;
      button.disabled=true;
      rabbit.setMood('thinking');
      try {
        await post('/enter',{},AbortSignal.timeout(12000));
      } catch (error) {
        code=''; button.disabled=false; rabbit.setMood('confused');
        $('authError').textContent=error.name==='Error'?error.message:'연결을 확인하고 다시 시도해 주세요.';
        return;
      }
      $('code').value='';
      rabbit.destroy();
      $('entry').hidden=true;
      document.querySelector('.app-shell').hidden=false;
      document.querySelector('.skip-link').hidden=false;
      enter();
    });
    $('exit').onclick=()=>{ code=''; location.replace(location.pathname); };
    window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
  }

  window.MarchRabbitWeb = { login, SAMPLE_TEXT, validateDocument, streamChat, extractDocument };
})();
