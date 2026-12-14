// 엔진 줄 부품 (원본 하나): 첫 실행 창(desktop/onboarding.html)과 앱 화면 설정 'AI 엔진'(src/slots/AgentWorkspace.jsx)이 같이 씀. 모양 = engine-rows.css
// AcoraEngineRows.mount(칸, 다리, { onStatus, t, sort }) → { refresh, setOrder, destroy }
//   sort (v19 B1, 설정 'AI 엔진'만) = { onOrder(엔진 id들), onRows([{id, el}]) }: 설치된 줄을 순서대로 위에 (맨 위 = '기본' 표시), 설치 안 된 줄은 아래
//     순서 바꾸기 = 손잡이 끌기(HTML 끌기) 또는 줄 메뉴 [위로]·[아래로] → onOrder(등록된 엔진 전체 순서) · 순서 원본은 부르는 쪽 (setOrder로 줌)
//     onRows = 설치된 줄마다 빈 칸(el) 하나 → 부르는 쪽이 모델·생각 깊이를 그림. 첫 실행 창은 sort 없이 = 전과 같음
//   t = 화면 글 (v15 4단계): 앱 화면은 사전 t(shared/i18n), 첫 실행 창은 메인이 준 글 (다리 texts)
//   다리 = preload의 엔진 줄 다리 (desktop/preload.cjs): status · recheck · install · login · saveKey · clearKey · openDocs · onInstall
//   엔진 목록·상태는 메인 프로세스가 줌 (desktop/engines/index.cjs) → 이 파일에 엔진 이름이 없음
// 모양 (시안 v3 EngineRow, 12-14 W8): 줄 = 상자 하나(줄 + API 키 칸) · 아이콘(mark: '<svg'면 그림, 아니면 글자) · 연결됨 = ✓만(글자는 툴팁) · 단추 = 회색 알약
//   ⋯ 메뉴 = [위로]·[아래로](순서 있을 때) · 공식 설치 문서 · 다시 확인 · API 키로 쓰기 / API 키 지우기(빨강) · 키 칸 = Esc 닫음 · 빈칸이면 [저장] 꺼짐
// 줄 상태 (data-state): checking 찾는 중 · missing 이 PC에 없음 [설치] · installing 설치 중 · login 로그인 필요 [로그인] · ready 연결됨 · error 한 줄 오류 + [다시 시도]
(function (g) {
  const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"></path></svg>';
  const GRIP = '<svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true"><circle cx="2" cy="3" r="1.4"></circle><circle cx="8" cy="3" r="1.4"></circle><circle cx="2" cy="8" r="1.4"></circle><circle cx="8" cy="8" r="1.4"></circle><circle cx="2" cy="13" r="1.4"></circle><circle cx="8" cy="13" r="1.4"></circle></svg>';
  const DOTS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle></svg>';
  const IC = { up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>', down: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>', docs: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>',
    recheck: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>', key: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></svg>',
    'clear-key': '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>' };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function mount(root, api, opts = {}) {
    const items = new Map(); // id → { s(상태), checking, loginWait, 화면 조각들 }
    let dead = false, seq = 0;
    const sort = opts.sort || null;
    let order = [], drag = null, shown = '';
    const t = opts.t, FAIL = { timeout: t('engineRows.fail.timeout'), locked: t('engineRows.fail.locked'), notfound: t('engineRows.fail.notFound'), other: t('engineRows.fail.other') };
    root.classList.add('eng-rows'); root.classList.toggle('eng-sort', !!sort);
    const wait = el('div', 'eng-card'); wait.dataset.engineWait = '';
    wait.append(el('span', 'eng-av', ''), (() => { const m = el('div', 'eng-main'); m.append(el('span', 'eng-meta', t('engineRows.searching'))); return m; })(), el('span', 'eng-spin'));
    root.append(wait);

    function build(s) {
      const it = { s, checking: false, loginWait: false };
      it.box = el('div', 'eng-item'); it.box.dataset.engine = s.id;
      const card = el('div', 'eng-card'), main = el('div', 'eng-main');
      it.meta = el('span', 'eng-meta');
      const nm = el('span', 'eng-nm', s.label);
      if (sort) {
        it.grip = el('span', 'eng-grip'); it.grip.innerHTML = GRIP; it.grip.draggable = true; it.grip.title = t('engineRows.drag'); it.grip.dataset.engineGrip = '';
        it.def = el('span', 'eng-def', t('engineRows.default')); it.def.dataset.engineDefault = '';
        it.slot = el('div', 'eng-slot');
        const head = el('span', 'eng-head'); head.append(nm, it.def);
        main.append(head, it.meta, it.slot);
        dragWire(it);
      } else main.append(nm, it.meta);
      it.spin = el('span', 'eng-spin');
      it.ok = el('span', 'eng-ok'); it.ok.innerHTML = CHECK; it.ok.title = t('engineRows.connected'); it.ok.setAttribute('aria-label', t('engineRows.connected'));
      it.act = el('button', 'eng-act'); it.act.type = 'button';
      const more = el('div', 'eng-more-wrap');
      it.more = el('button', 'eng-more'); it.more.type = 'button'; it.more.innerHTML = DOTS; it.more.title = t('engineRows.more'); it.more.setAttribute('aria-label', t('engineRows.more')); it.more.setAttribute('aria-haspopup', 'menu');
      it.menu = el('div', 'eng-menu'); it.menu.setAttribute('role', 'menu'); it.menu.hidden = true;
      it.more.onclick = (e) => { e.stopPropagation(); const open = it.menu.hidden; closeMenus(); it.menu.hidden = !open; };
      more.append(it.more, it.menu);
      const av = el('span', 'eng-av'); if (String(s.mark || '').startsWith('<svg')) av.innerHTML = s.mark; else av.textContent = s.mark || ''; // mark = 메인 프로세스의 엔진 정의 (desktop/engines)
      card.append(...(sort ? [it.grip] : []), av, main, it.spin, it.ok, it.act, more);
      it.key = el('form', 'eng-key'); it.key.hidden = true;
      it.input = el('input'); it.input.type = 'password'; it.input.placeholder = t('engineRows.apiKey'); it.input.autocomplete = 'off'; it.input.spellcheck = false; it.input.setAttribute('aria-label', t('engineRows.apiKey'));
      const save = el('button', 'eng-act', t('engineRows.save')); save.type = 'submit'; save.disabled = true;
      it.input.oninput = () => { save.disabled = !it.input.value.trim(); };
      it.input.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); it.input.value = ''; save.disabled = true; it.key.hidden = true; } }; // Esc = 키 칸만 닫음 (설정 창은 그대로)
      it.key.append(it.input, save);
      it.key.onsubmit = async (e) => {
        e.preventDefault();
        if (!it.input.value.trim()) return;
        save.disabled = true;
        const r = await api.saveKey(s.id, it.input.value).catch(() => ({ ok: false, error: t('engineRows.saveFailed') }));
        it.input.value = '';
        if (dead) return;
        it.err.hidden = !!r.ok; it.err.textContent = r.ok ? '' : r.error || t('engineRows.saveFailed');
        if (r.ok) { it.key.hidden = true; refresh(); }
      };
      it.err = el('div', 'eng-err'); it.err.hidden = true;
      it.box.append(card, it.key, it.err);
      root.append(it.box);
      items.set(s.id, it);
      return it;
    }
    // ---------- 순서 (sort) ----------
    // 보이는 순서: 설치된 줄(순서대로, 순서에 없는 것은 뒤) → 설치 안 된 줄. 움직일 수 있는 줄 = 설치된 줄
    const rank = (id) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
    const sorted = () => [...items.keys()].map((id, i) => [id, i]).sort((a, b) => (!items.get(a[0]).s.installed - !items.get(b[0]).s.installed) || (rank(a[0]) - rank(b[0])) || (a[1] - b[1])).map((x) => x[0]);
    const movable = () => sorted().filter((id) => items.get(id).s.installed);
    function layout() {
      if (!sort) return;
      const ids = sorted(), mv = movable();
      for (const id of ids) { const it = items.get(id); root.append(it.box); it.def.hidden = id !== mv[0]; it.grip.hidden = !mv.includes(id) || mv.length < 2; it.slot.hidden = !mv.includes(id); }
      if (sort.onRows && shown !== mv.join()) { shown = mv.join(); sort.onRows(mv.map((id) => ({ id, el: items.get(id).slot }))); }
    }
    const repaint = () => { for (const it of items.values()) paint(it); layout(); };
    // 설치된 줄의 새 순서 → 전체 순서(설치 안 된 줄은 뒤에 그대로)로 알림
    function commit(mv) { order = [...mv, ...sorted().filter((id) => !mv.includes(id))]; repaint(); sort.onOrder(order); }
    function move(id, d) { const mv = movable(), i = mv.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= mv.length) return; [mv[i], mv[j]] = [mv[j], mv[i]]; commit(mv); }
    const dropOff = () => { for (const it of items.values()) it.box.classList.remove('drag', 'over-a', 'over-b'); };
    function dragWire(it) {
      const id = it.s.id, after = (e) => { const r = it.box.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
      it.grip.addEventListener('dragstart', (e) => { drag = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); e.dataTransfer.setDragImage(it.box, 12, 20); it.box.classList.add('drag'); });
      it.grip.addEventListener('dragend', () => { drag = null; dropOff(); });
      it.box.addEventListener('dragover', (e) => { if (!drag || drag === id || !it.s.installed) return; e.preventDefault(); const a = after(e); it.box.classList.toggle('over-a', a); it.box.classList.toggle('over-b', !a); });
      it.box.addEventListener('dragleave', () => it.box.classList.remove('over-a', 'over-b'));
      it.box.addEventListener('drop', (e) => {
        if (!drag || drag === id || !it.s.installed) return;
        e.preventDefault();
        const mv = movable().filter((x) => x !== drag); mv.splice(mv.indexOf(id) + (after(e) ? 1 : 0), 0, drag);
        drag = null; dropOff(); commit(mv);
      });
    }

    const closeMenus = () => { for (const it of items.values()) it.menu.hidden = true; };
    const menuItem = (it, label, name, fn) => { const b = el('button', name === 'clear-key' ? 'danger' : ''); b.innerHTML = IC[name] || ''; b.append(label); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.engineMenu = name; b.onclick = () => { it.menu.hidden = true; fn(); }; it.menu.append(b); };

    async function install(it) { it.s.install = await api.install(it.s.id); if (!dead) paint(it); }
    async function login(it) {
      if (!(await api.login(it.s.id)) || dead) return;
      it.loginWait = true; paint(it);
      let n = 0; clearInterval(it.poll); // 로그인을 마치면 스스로 넘어감 (3초마다 확인, 5분까지)
      it.poll = setInterval(async () => { await refresh(); if (dead || it.s.ready || ++n >= 100) { clearInterval(it.poll); it.loginWait = false; if (!dead) paint(it); } }, 3000);
    }

    function paint(it) {
      const s = it.s, job = s.install;
      let state, meta, tip = '', act = null;
      if (it.checking) { state = 'checking'; meta = t('engineRows.searching'); }
      else if (job && job.running) { state = 'installing'; meta = job.phase === 'wait' ? t('engineRows.waitOtherInstall') : job.phase === 'retry-wait' ? t('engineRows.retryLater') : t('engineRows.installing'); }
      else if (!s.installed && job && job.phase === 'failed') { state = 'error'; meta = FAIL[job.cause] || FAIL.other; tip = (job.lines || []).slice(-8).join('\n'); act = [t('engineRows.retry'), install]; }
      else if (!s.installed) { state = s.error ? 'error' : 'missing'; meta = s.error || t('engineRows.notOnPc'); tip = s.error || ''; act = [t('engineRows.install'), install]; }
      else if (!s.ready) { state = 'login'; meta = it.loginWait ? t('engineRows.loggingIn') : t('engineRows.loginRequired'); act = [t('engineRows.login'), login]; }
      else { state = 'ready'; meta = [s.account, s.loggedIn && t('engineRows.loggedIn'), s.apiKey && t('engineRows.apiKey')].filter(Boolean).join(' · '); tip = s.version || ''; }
      it.box.dataset.state = state; it.box.dataset.install = job ? job.phase : '';
      it.meta.textContent = meta; it.meta.title = tip; it.meta.classList.toggle('bad', state === 'error');
      it.spin.hidden = !(state === 'checking' || state === 'installing');
      it.ok.hidden = state !== 'ready';
      it.act.hidden = !act;
      if (act) { it.act.textContent = act[0]; it.act.disabled = false; it.act.onclick = () => { it.act.disabled = true; act[1](it).catch(() => {}).finally(() => { it.act.disabled = false; }); }; }
      it.more.hidden = state === 'checking';
      it.menu.textContent = '';
      if (sort && s.installed) { const mv = movable(), i = mv.indexOf(s.id); if (i > 0) menuItem(it, t('engineRows.moveUp'), 'up', () => move(s.id, -1)); if (i >= 0 && i < mv.length - 1) menuItem(it, t('engineRows.moveDown'), 'down', () => move(s.id, 1)); }
      menuItem(it, t('engineRows.docs'), 'docs', () => api.openDocs(s.id));
      menuItem(it, t('engineRows.recheck'), 'recheck', () => refresh(true));
      if (s.canKey && s.installed && !s.apiKey) menuItem(it, t('engineRows.useApiKey'), 'key', () => { it.key.hidden = false; it.input.focus(); });
      if (s.apiKey) menuItem(it, t('engineRows.clearApiKey'), 'clear-key', async () => { await api.clearKey(s.id); refresh(); });
      if (s.apiKey || !s.installed) it.key.hidden = true;
    }

    // 상태 다시 읽기. byUser = 사람이 누른 '다시 확인' (줄이 '찾는 중'으로 바뀜, 앱 화면이면 바뀐 설정을 서버에 반영)
    async function refresh(byUser) {
      const my = ++seq;
      if (byUser) for (const it of items.values()) { it.checking = true; paint(it); }
      let list; try { list = await (byUser ? api.recheck() : api.status()); } catch { list = null; }
      if (dead || my !== seq) return;
      wait.remove();
      for (const it of items.values()) it.checking = false;
      for (const s of list || []) { const it = items.get(s.id) || build(s); it.s = s; }
      repaint();
      if (list && opts.onStatus) opts.onStatus(list);
    }

    api.onInstall((id, st) => { const it = items.get(id); if (dead || !it) return; it.s.install = st; paint(it); if (st && !st.running) refresh(); }); // 설치가 끝남(성공·실패) → 다시 확인 → 로그인 필요 또는 한 줄 오류
    document.addEventListener('click', closeMenus);
    refresh();
    return { refresh, setOrder(ids) { if (!sort || ids.join() === order.join()) return; order = [...ids]; repaint(); }, destroy() { dead = true; for (const it of items.values()) clearInterval(it.poll); api.onInstall(null); document.removeEventListener('click', closeMenus); root.textContent = ''; root.classList.remove('eng-rows', 'eng-sort'); } };
  }

  g.AcoraEngineRows = { mount };
})(globalThis);
