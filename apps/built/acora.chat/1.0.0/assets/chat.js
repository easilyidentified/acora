// 채팅 앱 v1 (acora.chat, 앱 규격 9절). SDK(window.Acora)만 씀 — 서버 API·다른 출처는 CSP로 막힘
// 흐름: agent.list → 기본 agent · storage 'state' {convId, agentId, rail} 복원 · conv.list(이 앱 대화)
//   보내기: 대화 없으면 conv.create(제목 '새 대화' → 서버가 첫 말로 제목 붙임) → conv.send → conv.messages
//   on('conv'): {working, doing, messageId, title, message{id,authorType,text,createdAt}} = 진행·새·바뀐 글 (글은 이벤트로 바로 반영, messageId만 오고 message가 없으면 빈틈 → 그때만 다시 읽음) / {partial} = 지금 쓰는 답(누적)
//   on('visibility'): 앱이 다시 보이면 한 번 다시 읽음(놓친 것 보충) · 멈추기 버튼 #stop = 답하는 중에만 보임 (Acora.conv.stop) · on('approval'): 승인 대기 여부 (카드는 호스트가 그림)
// 시험 표시: body[data-visible=1|0][data-focused=1|0] · #stop[hidden] · body[data-ready] · [data-msg=human|agent] · [data-partial] · [data-typing] · [data-conv=id] · [data-agent-opt=id] · [data-wait]
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = { app: $('app'), convs: $('convs'), railBtn: $('railBtn'), agentBtn: $('agentBtn'), agentAv: $('agentAv'), agentName: $('agentName'), menu: $('agentMenu'),
    new: $('new'), stop: $('stop'), log: $('log'), wait: $('wait'), err: $('err'), input: $('input'), send: $('send') };
  const S = { agents: [], agent: null, convs: [], conv: null, msgs: [], pending: [], partial: '', working: false, doing: '', waiting: false,
    seen: new Set(), unread: new Set(), busy: new Set(), rail: true, composing: false, expect: null }; // expect = 답을 기다리는 대화 id (서버 진행 표시가 오기 전 깜빡임 막음)
  const TOKENS = ['bg', 'surface', 'surface-2', 'text', 'muted', 'faint', 'border', 'accent', 'on-accent', 'ok', 'warn', 'err', 'r-ctl', 'r-md', 'r-card', 'hover']; // 글꼴은 패키지 것 (selected는 아래서 --sel로)

  // ---------- 테마 ----------
  function applyTheme(t) {
    if (!t || !t.tokens) return;
    const r = document.documentElement;
    r.dataset.theme = t.theme === 'light' ? 'light' : 'dark';
    for (const k of TOKENS) if (t.tokens[k]) r.style.setProperty('--' + k, t.tokens[k]);
    if (t.tokens.selected) r.style.setProperty('--sel', t.tokens.selected);
  }

  // ---------- 마크다운 일부 (굵게·목록·코드·링크). 링크는 열지 않고 주소를 글로 보임 ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function inline(s) {
    const keep = [], put = (h) => '\u0000' + (keep.push(h) - 1) + '\u0000';
    s = esc(s);
    s = s.replace(/`([^`\n]+)`/g, (m, c) => put('<code>' + c + '</code>'));
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, t, u) => put(t + ' <span class="url" title="' + u + '">' + u + '</span>'));
    s = s.replace(/https?:\/\/[^\s<\u0000]+[^\s<\u0000.,;:!?)\]'"]/g, (u) => put('<span class="url" title="' + u + '">' + u + '</span>'));
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
  }
  function md(src) {
    const parts = String(src || '').replace(/\r\n?/g, '\n').split(/^```[^\n]*\n?/m), out = [];
    parts.forEach((part, i) => {
      if (i % 2) { out.push('<pre><code>' + esc(part.replace(/\n$/, '')) + '</code></pre>'); return; }
      let para = [], list = null;
      const flushP = () => { if (para.length) out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; };
      const flushL = () => { if (list) out.push('<' + list.tag + '>' + list.items.map((x) => '<li>' + inline(x) + '</li>').join('') + '</' + list.tag + '>'); list = null; };
      for (const line of part.split('\n')) {
        const ul = line.match(/^\s*[-*•]\s+(.*)$/), ol = !ul && line.match(/^\s*\d+[.)]\s+(.*)$/);
        if (ul || ol) {
          const tag = ul ? 'ul' : 'ol';
          flushP(); if (list && list.tag !== tag) flushL();
          (list ||= { tag, items: [] }).items.push((ul || ol)[1]);
        } else if (!line.trim()) { flushP(); flushL(); }
        else { flushL(); para.push(line); }
      }
      flushP(); flushL();
    });
    return out.join('');
  }

  // ---------- 그리기 ----------
  const initial = (name) => esc(([...String(name || '?').trim()][0] || '?').toUpperCase());
  const avInner = (a) => (a && a.avatar ? '<img alt="" src="' + esc(a.avatar) + '">' : initial(a && a.name));
  const avatar = (a, lg) => '<span class="av' + (lg ? ' lg' : '') + '">' + avInner(a) + '</span>';
  const agentOf = (id) => S.agents.find((a) => a.id === id) || null;

  function drawAgent() {
    const a = S.agent;
    el.agentAv.innerHTML = avInner(a);
    el.agentName.textContent = a ? a.name : 'agent 없음';
    el.menu.innerHTML = S.agents.map((x) => '<button class="opt' + (a && x.id === a.id ? ' on' : '') + '" type="button" role="option" data-agent-opt="' + esc(x.id) + '">' + avatar(x) + '<span>' + esc(x.name) + '</span></button>').join('');
    canSend();
  }
  function drawConvs() {
    el.convs.innerHTML = S.convs.map((c) => {
      const dot = S.busy.has(c.id) ? '<span class="dot busy"></span>' : S.unread.has(c.id) ? '<span class="dot"></span>' : '';
      const ag = agentOf(c.agentId);
      return '<button class="conv' + (S.conv && S.conv.id === c.id ? ' on' : '') + '" type="button" role="listitem" data-conv="' + esc(c.id) + '" title="' + esc(c.title + (ag ? ' · ' + ag.name : '')) + '"><span class="t">' + esc(c.title) + '</span>' + dot + '</button>';
    }).join('');
  }
  function drawLog(force) {
    el.stop.hidden = !(S.conv && S.working);
    const box = el.log, near = force || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const a = S.conv ? agentOf(S.conv.agentId) || S.agent : S.agent;
    if (!S.msgs.length && !S.pending.length && !S.working && !S.partial) {
      box.innerHTML = a ? '<div class="empty">' + avatar(a, true) + '<span>' + esc(a.name) + '</span></div>' : '';
      return;
    }
    let html = '', prev = null;
    const row = (type, inner, attrs) => {
      const cont = prev === type, gap = prev && prev !== type; prev = type;
      return '<div class="row ' + type + (cont ? ' cont' : '') + (gap ? ' gap' : '') + (attrs.cls ? ' ' + attrs.cls : '') + '"' + (attrs.data || '') + '>'
        + (type === 'agent' ? avatar(a) : '') + '<div class="b">' + inner + '</div></div>';
    };
    for (const m of S.msgs) {
      html += m.authorType === 'human' ? row('human', esc(m.text), { data: ' data-msg="human" data-id="' + esc(m.id) + '"' })
        : row('agent', md(m.text), { data: ' data-msg="agent" data-id="' + esc(m.id) + '"' });
    }
    for (const p of S.pending) html += row('human', esc(p.text), { cls: 'pending', data: ' data-pending' });
    if (S.partial) html += row('agent', '<div class="caret">' + md(S.partial) + '</div>', { data: ' data-partial' });
    else if (waitingReply()) html += row('agent', '<span class="typing"><i></i><i></i><i></i></span>' + (S.doing && S.doing !== '생각 중' ? '<span class="doing">' + esc(S.doing) + '</span>' : ''), { data: ' data-typing' });
    box.innerHTML = '<div class="col">' + html + '</div>';
    if (near) box.scrollTop = box.scrollHeight;
  }
  const waitingReply = () => S.working || S.pending.length > 0 || (!!S.conv && S.expect === S.conv.id);
  function drawWait() { el.wait.hidden = !(S.conv && S.waiting); }
  function showErr(msg) { el.err.textContent = msg || ''; el.err.hidden = !msg; }
  function canSend() { el.send.disabled = !el.input.value.trim() || !S.agent || !S.agent.talk; }
  function grow() { el.input.style.height = 'auto'; el.input.style.height = Math.min(el.input.scrollHeight, 176) + 'px'; }

  // ---------- 상태 저장 ----------
  let saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => Acora.storage.set('state', { convId: S.conv ? S.conv.id : null, agentId: S.agent ? S.agent.id : null, rail: S.rail }).catch(() => {}), 200);
  }
  function setRail(on) { S.rail = on; el.app.classList.toggle('rail-off', !on); el.railBtn.setAttribute('aria-expanded', String(on)); }

  // ---------- 알림: 창이 안 보이거나 앱에 초점이 없을 때만 ----------
  const away = () => !Acora.ui.visible() || document.visibilityState !== 'visible' || !document.hasFocus();
  function ping(title, body) { if (away()) Acora.notify(title, String(body || '').replace(/\s+/g, ' ').slice(0, 120)).catch(() => {}); }

  // ---------- 대화 ----------
  let listT = 0;
  function loadConvs() {
    return Acora.conv.list().then((list) => {
      S.convs = list || [];
      if (S.conv) { const c = S.convs.find((x) => x.id === S.conv.id); if (c) S.conv = c; }
      for (const c of S.convs) { if (c.working) S.busy.add(c.id); else S.busy.delete(c.id); }
      drawConvs();
    }).catch(() => {});
  }
  const loadConvsSoon = () => { clearTimeout(listT); listT = setTimeout(loadConvs, 300); };

  let seq = 0;
  function refresh(first) {
    if (!S.conv) return Promise.resolve();
    const id = S.conv.id, my = ++seq;
    return Acora.conv.messages(id).then((r) => {
      if (!S.conv || S.conv.id !== id || my !== seq) return; // 그사이 다른 대화로 감
      const fresh = (r.messages || []).filter((m) => !S.seen.has(m.id));
      for (const m of r.messages || []) S.seen.add(m.id);
      const newAgent = fresh.filter((m) => m.authorType === 'agent');
      if (newAgent.length && S.expect === id) S.expect = null;
      if (!first && newAgent.length) { S.partial = ''; ping(S.agent ? S.agent.name : '채팅', newAgent[newAgent.length - 1].text); }
      S.msgs = r.messages || [];
      S.pending = S.pending.filter((p) => !fresh.some((m) => m.authorType === 'human' && m.text === p.text));
      S.waiting = !!r.waiting;
      S.working = !!(r.conv && r.conv.working);
      if (!S.working) { S.partial = ''; S.doing = ''; }
      drawLog(first); drawWait();
    }).catch((e) => { if (e.code === 'CONV_NOT_FOUND') { S.conv = null; S.msgs = []; drawLog(true); save(); } });
  }
  // 이벤트로 온 글 하나를 바로 반영 (다시 읽지 않음). 내 말이면 흐린 말풍선을 대체, 새 agent 글이면 부분 답을 비우고 알림
  function applyMsg(m) {
    const fresh = !S.seen.has(m.id); S.seen.add(m.id);
    const i = S.msgs.findIndex((x) => x.id === m.id);
    if (i >= 0) S.msgs[i] = m; else S.msgs.push(m);
    if (m.authorType === 'human') { const k = S.pending.findIndex((p) => p.text === m.text); if (k >= 0) S.pending.splice(k, 1); }
    else { if (S.expect === (S.conv && S.conv.id)) S.expect = null; if (fresh) { S.partial = ''; ping(S.agent ? S.agent.name : '채팅', m.text); } }
  }
  function openConv(id) {
    const c = S.convs.find((x) => x.id === id); if (!c) return;
    S.conv = c; S.msgs = []; S.pending = []; S.partial = ''; S.doing = ''; S.waiting = false; S.working = !!c.working; S.seen = new Set();
    S.unread.delete(c.id);
    const a = agentOf(c.agentId); if (a) S.agent = a;
    drawAgent(); drawConvs(); drawLog(true); drawWait(); showErr(''); save();
    refresh(true);
    el.input.focus();
  }
  function newChat() {
    S.conv = null; S.msgs = []; S.pending = []; S.partial = ''; S.doing = ''; S.working = false; S.waiting = false; S.seen = new Set();
    drawConvs(); drawLog(true); drawWait(); showErr(''); save();
    el.input.focus();
  }
  function pickAgent(id) {
    const a = agentOf(id); closeMenu(); if (!a) return;
    const same = S.agent && S.agent.id === a.id;
    S.agent = a; drawAgent();
    if (!same && S.conv) newChat(); else { drawLog(true); save(); } // 대화는 agent 1명 소속 → 다른 agent면 새 대화
  }

  function send() {
    const text = el.input.value.trim();
    if (!text || !S.agent || !S.agent.talk) return;
    el.input.value = ''; grow(); canSend(); showErr('');
    S.pending.push({ text }); drawLog(true);
    const agentId = S.agent.id;
    const conv = S.conv ? Promise.resolve(S.conv) : Acora.conv.create({ agentId, title: '새 대화' }).then((c) => {
      S.convs.unshift(c); S.conv = c; S.seen = new Set(); drawConvs(); save(); return c;
    });
    conv.then((c) => Acora.conv.send(c.id, text).then(() => c))
      .then((c) => { S.expect = c.id; if (S.conv && S.conv.id === c.id) return refresh(); })
      .then(loadConvsSoon)
      .catch((e) => {
        S.pending = S.pending.filter((p) => p.text !== text); drawLog();
        if (!el.input.value) { el.input.value = text; grow(); canSend(); }
        showErr(e.message || '보내지 못했어요');
      });
  }

  // ---------- agent 고르기 메뉴 ----------
  function openMenu() { if (!S.agents.length) return; el.menu.hidden = false; el.agentBtn.setAttribute('aria-expanded', 'true'); const on = el.menu.querySelector('.opt.on') || el.menu.querySelector('.opt'); if (on) on.focus(); }
  function closeMenu() { el.menu.hidden = true; el.agentBtn.setAttribute('aria-expanded', 'false'); }

  // ---------- 입력 ----------
  el.input.addEventListener('compositionstart', () => { S.composing = true; });
  el.input.addEventListener('compositionend', () => { S.composing = false; });
  el.input.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || ev.shiftKey) return;
    if (ev.isComposing || S.composing || ev.keyCode === 229) return; // 한글 조합 중 Enter는 글자 확정만
    ev.preventDefault(); send();
  });
  el.input.addEventListener('input', () => { grow(); canSend(); });
  el.send.addEventListener('click', send);
  el.new.addEventListener('click', newChat);
  el.stop.addEventListener('click', () => { if (S.conv) Acora.conv.stop(S.conv.id).catch((e) => showErr(e.message || '멈추지 못했어요')); });
  el.railBtn.addEventListener('click', () => { setRail(!S.rail); save(); });
  el.convs.addEventListener('click', (ev) => { const b = ev.target.closest('[data-conv]'); if (b) openConv(b.dataset.conv); });
  el.agentBtn.addEventListener('click', () => (el.menu.hidden ? openMenu() : closeMenu()));
  el.menu.addEventListener('click', (ev) => { const b = ev.target.closest('[data-agent-opt]'); if (b) pickAgent(b.dataset.agentOpt); });
  el.menu.addEventListener('keydown', (ev) => {
    const opts = [...el.menu.querySelectorAll('.opt')], i = opts.indexOf(document.activeElement);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); const n = opts[(i + (ev.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length]; if (n) n.focus(); }
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !el.menu.hidden) { closeMenu(); el.agentBtn.focus(); } });
  document.addEventListener('mousedown', (ev) => { if (!el.menu.hidden && !ev.target.closest('.pick')) closeMenu(); });

  // ---------- 호스트 알림 ----------
  let wasVisible = true;
  Acora.on('theme', applyTheme);
  Acora.on('conv', (e) => {
    if (!e || !e.convId) return;
    const cur = S.conv && S.conv.id === e.convId;
    if (e.partial !== undefined) { if (cur) { S.partial = e.partial; drawLog(); } return; }
    const was = S.busy.has(e.convId);
    if (e.working) S.busy.add(e.convId); else S.busy.delete(e.convId);
    const c = S.convs.find((x) => x.id === e.convId);
    if (c) { if (e.title) c.title = e.title; if (e.message) { S.convs.splice(S.convs.indexOf(c), 1); S.convs.unshift(c); } } // 제목·순서는 이벤트로
    if (cur) {
      S.working = !!e.working; S.doing = e.doing || '';
      if (e.message) applyMsg(e.message);
      if (!S.working) { S.partial = ''; S.doing = ''; }
      drawLog(); drawWait();
      if (e.messageId && !e.message) refresh(); // 빈틈 (글이 지워졌거나 못 실어 옴): 이때만 다시 읽음
    } else if (was && !e.working) { S.unread.add(e.convId); ping(c ? c.title : '채팅', '답이 왔어요'); }
    drawConvs();
    if (!c) loadConvsSoon(); // 처음 보는 대화만 목록을 다시 읽음
  });
  Acora.on('visibility', (e) => {
    if (!e) return;
    document.body.dataset.visible = e.visible ? '1' : '0'; document.body.dataset.focused = e.focused ? '1' : '0';
    if (e.visible && !wasVisible) { refresh(); loadConvsSoon(); } // 숨겨진 사이 놓친 것 보충
    wasVisible = !!e.visible;
  });
  Acora.on('approval', (e) => { if (e && S.conv && e.convId === S.conv.id) { S.waiting = !!e.waiting; drawWait(); } });

  // ---------- 시작 ----------
  setRail(window.innerWidth >= 720);
  Promise.all([
    Acora.ui.theme().then(applyTheme).catch(() => {}),
    Acora.agent.list().catch(() => []),
    Acora.storage.get('state').catch(() => null),
    Acora.conv.list().catch(() => []),
  ]).then(([, agents, st, convs]) => {
    S.agents = (agents || []).filter((a) => a.talk);
    S.convs = convs || [];
    for (const c of S.convs) if (c.working) S.busy.add(c.id);
    st = st && typeof st === 'object' ? st : {};
    if (typeof st.rail === 'boolean') setRail(st.rail);
    S.agent = agentOf(st.agentId) || S.agents.find((a) => a.default) || S.agents[0] || null;
    drawAgent(); drawConvs();
    if (!S.agents.length) showErr('말을 걸 수 있는 agent가 없어요');
    if (st.convId && S.convs.some((c) => c.id === st.convId)) openConv(st.convId); else { drawLog(true); el.input.focus(); }
    document.body.dataset.ready = '1';
  });
})();
