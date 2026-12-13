window.MarchRabbitWeb.login(function () {
  'use strict';
  const $ = function (id) { return document.getElementById(id); };
  const core = window.MarchRabbitWeb;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const moods = [
    { id: 'welcome', label: '반가워요', title: '반가움', move: '살짝 반기는 인사', line: '어서 오세요. 오늘은 어떤 일을 같이 해볼까요?' },
    { id: 'thinking', label: '곰곰이 생각 중', title: '생각', move: '갸우뚱, 고개 기울임', line: '음, 어떻게 풀어볼까요?\n차근차근 생각하고 있어요.' },
    { id: 'reading', label: '책에 푹 빠졌어요', title: '읽기', move: '차분하게 끄덕끄덕', line: '한 줄씩 꼼꼼하게 읽을게요.\n중요한 문장은 놓치지 않도록!' },
    { id: 'happy', label: '기분이 좋아요', title: '기쁨', move: '기뻐서 살짝 통통', line: '찾았어요! 같이 살펴볼까요?\n도움이 되었다면 기뻐요.' },
    { id: 'confused', label: '어라, 잠깐만요', title: '당황', move: '조금 머쓱한 멈칫', line: '어라, 조금 헷갈렸어요.\n한 번만 더 알려주실래요?' },
    { id: 'sleepy', label: '잠깐 쉬고 있어요', title: '졸림', move: '새근새근, 느린 호흡', line: '책을 꼭 안고 잠깐 쉬어요.\n필요하면 살짝 불러 주세요.' }
  ];
  let motion = !reducedMotion.matches;
  const mainRabbit = window.RabbitMascot.mount($('mainRabbit'), { mood: 'welcome', animated: motion, interactive: false });
  const previewRabbits = [];
  let currentView = 'chat';
  let currentMood = 'welcome';
  let history = [];
  let job = null;
  let results = [];
  let sourceSnapshot = '';
  let toastTimer = null;
  let playTimer = null;
  let idleTimer = null;
  let reactionTimer = null;
  let beforePet = null;
  let lastActivity = Date.now();

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  function announce(text) { $('liveStatus').textContent = text; }
  function notify(text) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    toastTimer = setTimeout(function () { $('toast').hidden = true; }, 2900);
  }

  function setMood(id, line) {
    const mood = moods.find(function (item) { return item.id === id; }) || moods[0];
    clearTimeout(reactionTimer);
    beforePet = null;
    currentMood = mood.id;
    mainRabbit.setMood(mood.id);
    $('moodLabel').textContent = mood.label;
    $('rabbitDialogue').textContent = line || mood.line;
    document.querySelectorAll('.companion-moods button, .expression-card').forEach(function (button) {
      const active = button.dataset.mood === mood.id;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function updateMotionButton() {
    $('motionToggle').setAttribute('aria-pressed', String(motion));
    $('motionToggle').setAttribute('aria-label', motion ? '마스코트 움직임 끄기' : '마스코트 움직임 켜기');
    $('motionToggle').replaceChildren(icon(motion ? 'pause' : 'play'));
    $('motionToggle').title = motion ? '움직임 잠시 쉬기' : '살랑살랑 움직이기';
  }

  $('motionToggle').addEventListener('click', function () {
    if (reducedMotion.matches) {
      motion = false;
      notify('기기의 동작 줄이기 설정에 맞춰 정지 표정을 보여드려요.');
    } else {
      motion = !motion;
      notify(motion ? '토끼가 다시 살랑살랑 움직여요.' : '움직임을 잠시 쉬어요. 표정은 계속 바뀌어요.');
    }
    mainRabbit.setMotion(motion);
    previewRabbits.forEach(function (rabbit) { rabbit.setMotion(motion); });
    updateMotionButton();
  });
  reducedMotion.addEventListener('change', function (event) {
    if (event.matches) {
      motion = false;
      mainRabbit.setMotion(false);
      previewRabbits.forEach(function (rabbit) { rabbit.setMotion(false); });
      updateMotionButton();
    }
  });
  updateMotionButton();
  $('blinkRabbit').addEventListener('click', function () {
    mainRabbit.blink();
    if (!motion || reducedMotion.matches) notify('움직임이 꺼져 있어요. 재생 버튼으로 켤 수 있어요.');
  });
  $('petRabbit').addEventListener('click', function () {
    if (job) { mainRabbit.react(); return; }
    stopExpressionPlay();
    clearTimeout(reactionTimer);
    const restore = beforePet || { mood:currentMood, line:$('rabbitDialogue').textContent };
    const { mood:restoreMood, line:restoreLine } = restore;
    setMood('happy', '헤헤, 쓰다듬어 주셨네요.\n조금 더 힘이 났어요!');
    beforePet = restore;
    mainRabbit.react();
    reactionTimer = setTimeout(function () {
      if (job) setMood(job.type === 'document' ? 'reading' : 'thinking');
      else setMood(restoreMood === 'sleepy' ? 'welcome' : restoreMood, restoreMood === 'sleepy' ? undefined : restoreLine);
    }, 2800);
  });

  function selectView(view, options) {
    options = options || {};
    if (!['chat', 'documents', 'expressions'].includes(view)) view = 'chat';
    if (currentView !== view && job) {
      notify('진행 중인 작업이 있어요. 끝날 때까지 기다리거나 멈추기를 눌러 주세요.');
      return;
    }
    stopExpressionPlay();
    currentView = view;
    document.body.dataset.view = view;
    document.querySelector('.companion-moods').hidden = view !== 'expressions';
    if (!options.noHash) window.scrollTo({top:0,behavior:'instant'});
    document.querySelectorAll('.view').forEach(function (section) {
      const active = section.id === 'view-' + view;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
    });
    document.querySelectorAll('.main-nav .nav-item').forEach(function (button) {
      const active = button.dataset.view === view;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    const titles = { chat: ['토끼와 대화', '대화'], documents: ['토끼와 문서 읽기', '문서 읽기'], expressions: ['토끼의 작은 표정들', '토끼의 표정'] };
    $('pageTitle').textContent = titles[view][0];
    $('breadcrumbView').textContent = titles[view][1];
    $('resetChat').hidden = view !== 'chat';
    if (job) return;
    if (view === 'documents' && results.length) setMood('happy','줄 번호를 누르면 원문을 확인할 수 있어요.');
    else if (view === 'documents') setMood('reading', '읽을 문서가 있나요?\n한 줄씩 같이 살펴볼게요.');
    if (view === 'chat') {
      if (history.length) setMood('happy','이어서 궁금한 점을 물어보세요.');
      else setMood('welcome');
    }
    if (view === 'expressions') setMood('welcome', '제 표정이 궁금하셨나요?\n아래에서 하나씩 눌러 보세요.');
    if (!options.noHash) window.history.replaceState(null, '', '#' + view);
  }
  document.querySelectorAll('[data-view]').forEach(function (button) {
    button.addEventListener('click', function (event) { event.preventDefault(); selectView(button.dataset.view); });
  });
  document.querySelector('.brand').addEventListener('click', function (event) { event.preventDefault(); selectView('chat'); });
  window.addEventListener('hashchange', function () { selectView(location.hash.slice(1), { noHash: true }); });

  function stopExpressionPlay() {
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    $('playExpressions').replaceChildren(icon('play'), document.createTextNode('표정 이어 보기'));
  }

  function chooseExpression(mood) {
    if (job) { notify('작업이 끝나면 토끼의 다른 표정도 만나보세요.'); return; }
    clearTimeout(reactionTimer);
    stopExpressionPlay();
    setMood(mood);
    mainRabbit.react();
    if (window.matchMedia('(max-width: 760px)').matches) {
      const selected = moods.find(function (item) { return item.id === mood; });
      if (selected) notify('토끼: ' + selected.line.replace(/\n/g, ' '));
    }
  }
  document.querySelectorAll('.companion-moods [data-mood]').forEach(function (button) { button.addEventListener('click', function () { chooseExpression(button.dataset.mood); }); });
  moods.forEach(function (mood) {
    const button = document.createElement('button');
    button.className = 'expression-card';
    button.dataset.mood = mood.id;
    button.setAttribute('aria-label', mood.title + ' 표정 보기, ' + mood.move);
    const art = document.createElement('span'); art.className = 'expression-art';
    const title = document.createElement('strong'); title.textContent = mood.title;
    const move = document.createElement('small'); move.textContent = mood.move;
    button.append(art, title, move);
    $('expressionGrid').appendChild(button);
    const rabbit = window.RabbitMascot.mount(art, { mood: mood.id, animated: motion, interactive: false });
    previewRabbits.push(rabbit);
    button.addEventListener('click', function () { chooseExpression(mood.id); rabbit.react(); });
  });
  $('playExpressions').addEventListener('click', function () {
    if (playTimer) { stopExpressionPlay(); return; }
    let index = 0;
    setMood(moods[index].id);
    mainRabbit.react();
    $('playExpressions').replaceChildren(icon('pause'), document.createTextNode('이어 보기 멈추기'));
    playTimer = setInterval(function () {
      index += 1;
      if (index >= moods.length) { stopExpressionPlay(); return; }
      setMood(moods[index].id);
      mainRabbit.react();
    }, 4100);
  });

  function messageElement(role, text, pending) {
    const node = document.createElement('article'); node.className = 'message ' + role;
    if (role === 'assistant') { const avatar = document.createElement('span'); avatar.className = 'message-avatar'; avatar.setAttribute('aria-hidden', 'true'); node.appendChild(avatar); }
    const content = document.createElement('div'); content.className = 'message-content';
    if (role === 'assistant') { const name = document.createElement('div'); name.className = 'message-name'; name.textContent = '3월토끼'; content.appendChild(name); }
    const bubble = document.createElement('div'); bubble.className = 'message-bubble'; bubble.textContent = text;
    content.appendChild(bubble);
    const stamp = document.createElement('div'); stamp.className = 'message-stamp';
    if (pending) { bubble.replaceChildren(); const dots = document.createElement('span'); dots.className = 'loading-dots'; dots.setAttribute('aria-label', '답변 작성 중'); for (let i = 0; i < 3; i++) dots.appendChild(document.createElement('i')); bubble.appendChild(dots); }
    content.appendChild(stamp);
    node.appendChild(content);
    $('messages').appendChild(node);
    return { node: node, bubble: bubble, stamp: stamp, content: content };
  }
  function scrollMessages() { $('messages').scrollTop = $('messages').scrollHeight; }
  function setChatBusy(busy) {
    $('sendChat').hidden = busy;
    $('stopChat').hidden = !busy;
    $('chatInput').disabled = busy;
    $('resetChat').disabled = busy;
    document.querySelectorAll('.starter-card, #analogyPrompt').forEach(function (button) { button.disabled = busy; });
  }
  function updateChatCount() {
    const length = Array.from($('chatInput').value).length;
    $('chatCount').textContent = String(length);
    $('chatCount').classList.toggle('over-limit', length > 500);
    if (length <= 500) $('chatError').hidden = true;
  }
  $('chatInput').addEventListener('input', updateChatCount);
  $('chatInput').addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); $('chatForm').requestSubmit(); }
  });
  async function submitChat(prompt) {
    if (job) { notify('지금 하는 일을 마친 뒤에 도와드릴게요.'); return; }
    const input = (typeof prompt === 'string' ? prompt : $('chatInput').value).trim();
    if (!input) { $('chatInput').focus(); setMood('welcome', '어떤 이야기를 나눌까요?\n궁금한 걸 한 줄 적어 주세요.'); return; }
    if (Array.from(input).length > 500) { $('chatError').textContent = '질문은 500자 안으로 적어 주세요.'; $('chatError').hidden = false; setMood('confused', '한 번에 조금씩 이야기해요.\n질문을 500자 안으로 줄여주세요.'); return; }
    clearTimeout(reactionTimer); stopExpressionPlay();
    $('chatWelcome').hidden = true;
    $('messages').hidden = false;
    $('followup').hidden = true;
    messageElement('user', input);
    const assistant = messageElement('assistant', '', true);
    $('chatInput').value = ''; updateChatCount();
    setChatBusy(true);
    setMood('thinking', '질문을 읽고 있어요.\n차근차근 답해 볼게요.');
    const controller = new AbortController();
    job = { type:'chat', controller };
    const started = performance.now();
    assistant.stamp.textContent = '생각하고 있어요. 첫 답변은 조금 더 걸릴 수 있어요.';
    announce('질문을 받았어요.');
    scrollMessages();
    const slow = setTimeout(() => {
      setMood('thinking','아직 준비 중이에요.\n조금만 더 기다려 주세요.');
      assistant.stamp.textContent='모델을 준비하고 있어요. 잠시 기다리거나 멈출 수 있어요.';
    }, 10000);
    let received=false;
    try {
      const {answer,truncated}=await core.streamChat(input,history,controller.signal,text=>{
        if (!received) {
          clearTimeout(slow); received=true;
          assistant.stamp.textContent='답변을 적고 있어요.';
          setMood('thinking','답변을 쓰고 있어요.');
        }
        const log=$('messages');
        const follow=log.scrollHeight-log.clientHeight-log.scrollTop < 80;
        assistant.bubble.textContent=text;
        if (follow) scrollMessages();
      });
      if (controller.signal.aborted) throw Error();
      const log=$('messages');
      const atBottom=log.scrollHeight-log.clientHeight-log.scrollTop < 80;
      assistant.stamp.textContent=truncated?'길이 제한에 도달했어요. 이어서 질문해 주세요.':
        '답변 완료 · '+((performance.now()-started)/1000).toFixed(1)+'초';
      const copy = document.createElement('button');
      copy.className = 'message-copy'; copy.textContent = '답변 복사';
      copy.addEventListener('click', () => copyText(answer));
      assistant.content.appendChild(copy);
      history=[...history,Array.from(input).slice(0,200).join(''),Array.from(answer.trim()).slice(0,350).join('')].slice(-4);
      setMood('happy','답변을 적었어요!\n이어서 궁금한 것도 물어보세요.');
      if (/docker/i.test(input) && !/비유/.test(input)) $('followup').hidden=false;
      if (atBottom) scrollMessages();
      announce('답변이 완성되었어요.');
    } catch (err) {
      const stopped=controller.signal.aborted;
      if (!received) assistant.bubble.textContent=stopped?'답변 작성을 멈췄어요.':describeError(err);
      assistant.stamp.textContent=stopped?'사용자가 중단함':received?describeError(err):'응답 실패';
      setMood(stopped?'sleepy':'confused', stopped?'잠깐 쉬었다가 다시 시작해요.':'연결을 확인하고 다시 시도해 주세요.');
      $('chatInput').value=input;
      updateChatCount();
      announce(assistant.stamp.textContent);
      scrollMessages();
    } finally {
      clearTimeout(slow);
      job=null;
      setChatBusy(false);
      if (!matchMedia('(max-width: 760px)').matches) $('chatInput').focus({preventScroll:true});
    }
  }
  function describeError(err) {
    return err.name==='Error' ? err.message : '시연 서버와 연결이 끊겼어요. 잠시 후 다시 시도해 주세요.';
  }
  $('chatForm').addEventListener('submit', function (event) { event.preventDefault(); submitChat(); });
  document.querySelectorAll('[data-prompt]').forEach(function (button) { button.addEventListener('click', function () { submitChat(button.dataset.prompt); }); });
  $('analogyPrompt').addEventListener('click', function () { submitChat('그걸 쉬운 비유로 다시 설명해 줘.'); });
  $('stopChat').addEventListener('click', function () {
    if (!job || job.type !== 'chat') return;
    job.controller.abort();
  });
  $('resetChat').addEventListener('click', function () {
    if (job) return;
    history = []; $('messages').replaceChildren(); $('messages').hidden = true; $('chatWelcome').hidden = false; $('followup').hidden = true; $('chatInput').value = ''; $('chatError').hidden = true; updateChatCount(); setMood('welcome', '새 페이지를 펼쳤어요.\n어떤 이야기부터 시작할까요?'); notify('새 대화를 시작했어요.');
  });

  function updateDocumentCount() {
    const validation = core.validateDocument($('documentInput').value);
    $('docCount').textContent = validation.chars.toLocaleString('ko-KR') + ' / 1,400자';
    $('docLineCount').textContent = validation.lines + ' / 60줄';
    $('docCount').classList.toggle('over-limit', validation.chars > 1400 || validation.bytes > 6000);
    $('docLineCount').classList.toggle('over-limit', validation.lines > 60);
    return validation;
  }
  function clearResults() {
    results = []; sourceSnapshot = ''; $('numberedSource').replaceChildren(); $('resultEmpty').hidden = false; $('resultEmpty').querySelector('strong').textContent = '아직 책갈피가 없어요.'; $('resultList').hidden = true; $('resultList').replaceChildren(); $('resultActions').hidden = true; $('sourceReview').hidden = true; $('resultCount').textContent = '최대 3개';
  }
  $('documentInput').addEventListener('input', function () {
    updateDocumentCount(); $('docError').hidden = true; clearResults();
    if (!job) setMood('reading', '원문을 준비하면 핵심 문장 찾기를 눌러 주세요.');
     $('fileName').textContent = '직접 입력';
  });
  $('loadSample').addEventListener('click', function () {
    if (job) return;
    $('documentInput').value = core.SAMPLE_TEXT; $('fileName').textContent = '전시 준비 회의록'; $('docError').hidden = true; clearResults(); updateDocumentCount(); setMood('reading', '회의록을 펼쳤어요.\n바뀐 일정도 함께 살펴봐요.');
  });
  $('clearDocument').addEventListener('click', function () {
    if (job) return;
    $('documentInput').value = ''; $('fileName').textContent = '직접 입력'; $('docError').hidden = true; clearResults(); updateDocumentCount(); setMood('welcome', '새 문서를 기다리고 있어요.\n여기에 편하게 넣어 주세요.');
  });
  $('openFile').addEventListener('click', function () { if (!job) $('fileInput').click(); });
  $('fileInput').addEventListener('change', async function () {
    const file = $('fileInput').files[0];
    if (!file) return;
    function fail(message) { $('docError').textContent = message; $('docError').hidden = false; setMood('confused', message); }
    try {
      if (!/\.(txt|md)$/i.test(file.name)) { fail('TXT 또는 MD 파일을 골라 주세요.'); return; }
      if (file.size > 6000) { fail('6,000바이트 이하의 작은 문서를 골라 주세요.'); return; }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (job) { notify('진행 중인 작업을 마친 뒤 파일을 다시 열어 주세요.'); return; }
      const validation = core.validateDocument(text);
      if (!validation.ok) { fail(validation.error); return; }
      $('documentInput').value = validation.text; $('fileName').textContent = file.name; $('docError').hidden = true; clearResults(); updateDocumentCount(); setMood('reading', '문서를 잘 받았어요.\n어떤 문장이 중요한지 살펴볼까요?');
    } catch (error) { fail('UTF-8로 저장된 TXT·MD 파일인지 확인해 주세요.'); }
    finally { $('fileInput').value = ''; }
  });
  function setDocumentBusy(busy) {
    $('extractDocument').hidden = busy; $('stopDocument').hidden = !busy;
    ['documentInput', 'openFile', 'loadSample', 'clearDocument'].forEach(function (id) { $(id).disabled = busy; });
  }
  function focusLine(number) {
    const line = $('source-line-' + number);
    if (!line) return;
    document.querySelectorAll('.source-line.is-focused').forEach(function (row) { row.classList.remove('is-focused'); });
    line.classList.add('is-focused');
    line.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
    line.focus({ preventScroll: true });
  }
  function renderResults() {
    $('resultEmpty').hidden = results.length > 0;
    $('resultList').hidden = results.length === 0;
    $('resultActions').hidden = results.length === 0;
    $('sourceReview').hidden = results.length === 0;
    $('resultCount').textContent = results.length + '개 책갈피';
    $('resultList').replaceChildren();
    $('numberedSource').replaceChildren();
    results.forEach(function (result) {
      const item = document.createElement('article'); item.className = 'result-item';
      const head = document.createElement('header');
      const label = document.createElement('span'); label.className = 'result-label'; label.textContent = result.label;
      const link = document.createElement('button'); link.className = 'line-link'; link.textContent = '원문 ' + result.number + '줄'; link.addEventListener('click', function () { focusLine(result.number); });
      const text = document.createElement('p'); text.textContent = result.text;
      head.append(label, link); item.append(head, text); $('resultList').appendChild(item);
    });
    sourceSnapshot.split('\n').forEach(function (line, index) {
      const row = document.createElement('div'); row.className = 'source-line'; row.id = 'source-line-' + (index + 1); row.tabIndex = -1;
      row.classList.toggle('is-selected', results.some(function (result) { return result.number === index + 1; }));
      const number = document.createElement('span'); number.className = 'source-number'; number.textContent = String(index + 1);
      const text = document.createElement('span'); text.className = 'source-text'; text.textContent = line || ' ';
      row.append(number, text); $('numberedSource').appendChild(row);
    });
  }
  $('extractDocument').addEventListener('click', async function () {
    if (job) { notify('지금 하는 일을 마친 뒤에 문서를 읽을게요.'); return; }
    const validation = updateDocumentCount();
    if (!validation.ok) { $('docError').textContent = validation.error; $('docError').hidden = false; setMood('confused', validation.error); return; }
    if (!validation.text.trim()) { $('docError').textContent = '먼저 읽을 문서를 넣어 주세요.'; $('docError').hidden = false; setMood('welcome', '읽을 문서를 기다리고 있어요.\n회의록 예시부터 시작해 볼까요?'); $('documentInput').focus(); return; }
    clearTimeout(reactionTimer); stopExpressionPlay(); clearResults(); $('docError').hidden = true; $('resultEmpty').hidden = true; $('resultLoading').hidden = false; setDocumentBusy(true); setMood('reading', '한 줄씩 읽고 있어요.\n중요한 문장에 책갈피를 꽂을게요.');
    const controller=new AbortController();
    job={type:'document',controller};
    announce('원문을 읽고 있어요.');
    try {
      const points=await core.extractDocument(validation.text,controller.signal);
      if (controller.signal.aborted) throw Error();
      sourceSnapshot=validation.text;
      results=points;
      renderResults();
      if (results.length) {
        setMood('happy','책갈피 '+results.length+'개를 꽂았어요!\n줄 번호를 눌러 원문도 확인해요.');
        announce('핵심 문장 '+results.length+'개를 찾았어요.');
        if (window.matchMedia('(max-width: 1279px)').matches) {
          document.querySelector('.results-panel').scrollIntoView({block:'start', behavior:reducedMotion.matches?'instant':'smooth'});
        }
      } else {
        setMood('confused','꼭 집어 고를 문장이 없어요.\n원문을 확인해 주세요.');
        $('resultEmpty').querySelector('strong').textContent='핵심 문장을 찾지 못했어요.';
      }
    } catch(err) {
      clearResults();
      const stopped=controller.signal.aborted;
      const message=stopped?'읽기를 멈췄어요. 원문은 그대로 두었어요.':describeError(err);
      $('docError').textContent=message; $('docError').hidden=false;
      setMood(stopped?'sleepy':'confused',message);
      announce(message);
    } finally {
      job=null; $('resultLoading').hidden=true; setDocumentBusy(false);
    }
  });
  $('stopDocument').addEventListener('click', () => {
    if (job?.type==='document') job.controller.abort();
  });
  function resultText() {
    return '3월토끼 · 문서 책갈피\n파일: ' + $('fileName').textContent + '\n3월토끼가 고른 원문입니다. 원문을 함께 확인해 주세요.\n\n' + results.map(function (result) { return '[' + result.number + '줄 · ' + result.label + ']\n' + result.text; }).join('\n\n');
  }
  async function copyText(text) {
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      notify('복사했어요. 필요한 곳에 붙여 넣어 보세요.');
    } catch (error) {
      const input = document.createElement('textarea'); input.value = text; input.style.position = 'fixed'; input.style.top = '0'; input.style.opacity = '0'; document.body.appendChild(input); input.select();
      let success = false; try { success = document.execCommand('copy'); } catch (copyError) { success = false; }
      input.remove(); notify(success ? '복사했어요.' : '복사가 허용되지 않았어요. 내용을 직접 선택해 주세요.');
    }
  }
  $('copyResults').addEventListener('click', function () { if (results.length) copyText(resultText()); });
  $('saveResults').addEventListener('click', function () {
    if (!results.length) return;
    const blob = new Blob(['\ufeff', resultText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'MarchRabbit_문서_책갈피.txt'; document.body.appendChild(link); link.click(); link.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 15000);
    setMood('happy', '책갈피를 파일로 준비했어요.\n다운로드를 시작할게요!'); notify('TXT 파일 다운로드를 시작했어요.');
  });
  $('guideButton').addEventListener('click', function () { $('guideDialog').showModal(); });
  $('closeGuide').addEventListener('click', function () { $('guideDialog').close(); });
  $('startGuide').addEventListener('click', function () { $('guideDialog').close(); selectView('chat'); });
  $('guideDialog').addEventListener('click', function (event) { if (event.target === $('guideDialog')) { const rect = $('guideDialog').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('guideDialog').close(); } });
  function activity() {
    lastActivity = Date.now();
    if (currentMood === 'sleepy' && !job && !playTimer && document.activeElement === $('chatInput')) setMood('welcome', '앗, 오셨네요!\n어떤 이야기를 나눌까요?');
  }
  document.addEventListener('pointerdown', activity, { passive: true });
  document.addEventListener('keydown', activity);
  idleTimer = setInterval(function () { if (!document.hidden && !job && !playTimer && Date.now() - lastActivity > 75000 && currentMood !== 'sleepy') setMood('sleepy'); }, 15000);
  window.addEventListener('pagehide', function () { clearTimeout(toastTimer); clearTimeout(reactionTimer); clearInterval(idleTimer); stopExpressionPlay(); if (job) job.controller.abort(); mainRabbit.destroy(); previewRabbits.forEach(function (rabbit) { rabbit.destroy(); }); });
  const screen=window.visualViewport;
  function fitKeyboard() {
    const composing=document.activeElement===$('chatInput') && window.innerWidth<=760;
    const raised=composing && (window.innerHeight-screen.height>90 || screen.height<540);
    document.body.classList.toggle('keyboard',raised);
    if (raised) {
      document.documentElement.style.setProperty('--typing-height',screen.height+'px');
      window.scrollTo(0,0);
    }
  }
  if (screen) {
    screen.addEventListener('resize',fitKeyboard);
    $('chatInput').addEventListener('focus',fitKeyboard);
    $('chatInput').addEventListener('blur',fitKeyboard);
  }
  updateDocumentCount();
  selectView(location.hash.slice(1) || 'chat', { noHash: true });
});
