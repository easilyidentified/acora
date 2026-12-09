// 엔진 줄 부품 (원본 하나): 첫 실행 창(desktop/onboarding.html)과 앱 화면 설정 'AI 엔진'(src/slots/AgentWorkspace.jsx)이 같이 씀. 모양 = engine-rows.css
// AcoraEngineRows.mount(칸, 다리, { onStatus, t }) → { refresh, destroy }
//   t = 화면 글 (v15 4단계): 앱 화면은 사전 t(shared/i18n), 첫 실행 창은 메인이 준 글 (다리 texts)
//   다리 = preload의 엔진 줄 다리 (desktop/preload.cjs): status · recheck · install · login · saveKey · clearKey · openDocs · onInstall
//   엔진 목록·상태는 메인 프로세스가 줌 (desktop/engines/index.cjs) → 이 파일에 엔진 이름이 없음
// 줄 상태 (data-state): checking 찾는 중 · missing 이 PC에 없음 [설치] · installing 설치 중 · login 로그인 필요 [로그인] · ready 연결됨 · error 한 줄 오류 + [다시 시도]
(function (g) {
  const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"></path></svg>';
  const DOTS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><circle cx="19" cy="12" r="1.6"></circle></svg>';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

  function mount(root, api, opts = {}) {
    const items = new Map(); // id → { s(상태), checking, loginWait, 화면 조각들 }
    let dead = false, seq = 0;
    const t = opts.t, FAIL = { timeout: t('engineRows.fail.timeout'), locked: t('engineRows.fail.locked'), notfound: t('engineRows.fail.notFound'), other: t('engineRows.fail.other') };
    root.classList.add('eng-rows');
    const wait = el('div', 'eng-card'); wait.dataset.engineWait = '';
    wait.append(el('span', 'eng-av', ''), (() => { const m = el('div', 'eng-main'); m.append(el('span', 'eng-meta', t('engineRows.searching'))); return m; })(), el('span', 'eng-spin'));
    root.append(wait);

    function build(s) {
      const it = { s, checking: false, loginWait: false };
      it.box = el('div', 'eng-item'); it.box.dataset.engine = s.id;
      const card = el('div', 'eng-card'), main = el('div', 'eng-main');
      it.meta = el('span', 'eng-meta');
      main.append(el('span', 'eng-nm', s.label), it.meta);
      it.spin = el('span', 'eng-spin');
      it.ok = el('span', 'eng-ok'); it.ok.innerHTML = CHECK; it.ok.append(t('engineRows.connected'));
      it.act = el('button', 'eng-act'); it.act.type = 'button';
      const more = el('div', 'eng-more-wrap');
      it.more = el('button', 'eng-more'); it.more.type = 'button'; it.more.innerHTML = DOTS; it.more.title = t('engineRows.more'); it.more.setAttribute('aria-label', t('engineRows.more')); it.more.setAttribute('aria-haspopup', 'menu');
      it.menu = el('div', 'eng-menu'); it.menu.setAttribute('role', 'menu'); it.menu.hidden = true;
      it.more.onclick = (e) => { e.stopPropagation(); const open = it.menu.hidden; closeMenus(); it.menu.hidden = !open; };
      more.append(it.more, it.menu);
      card.append(el('span', 'eng-av', s.mark), main, it.spin, it.ok, it.act, more);
      it.key = el('form', 'eng-key'); it.key.hidden = true;
      it.input = el('input'); it.input.type = 'password'; it.input.placeholder = t('engineRows.apiKey'); it.input.autocomplete = 'off'; it.input.spellcheck = false; it.input.setAttribute('aria-label', t('engineRows.apiKey'));
      const save = el('button', 'eng-act', t('engineRows.save')); save.type = 'submit';
      it.key.append(it.input, save);
      it.key.onsubmit = async (e) => {
        e.preventDefault();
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
    const closeMenus = () => { for (const it of items.values()) it.menu.hidden = true; };
    const menuItem = (it, label, name, fn) => { const b = el('button', '', label); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.engineMenu = name; b.onclick = () => { it.menu.hidden = true; fn(); }; it.menu.append(b); };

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
      else if (!s.ready) { state = 'login'; meta = it.loginWait ? t('engineRows.loggingIn') : t('engineRows.loginRequired'); act = [t('engineRows.login'), login, true]; }
      else { state = 'ready'; meta = [s.account, s.loggedIn && t('engineRows.loggedIn'), s.apiKey && t('engineRows.apiKey')].filter(Boolean).join(' · '); tip = s.version || ''; }
      it.box.dataset.state = state; it.box.dataset.install = job ? job.phase : '';
      it.meta.textContent = meta; it.meta.title = tip; it.meta.classList.toggle('bad', state === 'error');
      it.spin.hidden = !(state === 'checking' || state === 'installing');
      it.ok.hidden = state !== 'ready';
      it.act.hidden = !act;
      if (act) { it.act.textContent = act[0]; it.act.classList.toggle('pri', !!act[2]); it.act.disabled = false; it.act.onclick = () => { it.act.disabled = true; act[1](it).catch(() => {}).finally(() => { it.act.disabled = false; }); }; }
      it.more.hidden = state === 'checking';
      it.menu.textContent = '';
      if (s.canKey && s.installed && !s.apiKey) menuItem(it, t('engineRows.useApiKey'), 'key', () => { it.key.hidden = false; it.input.focus(); });
      if (s.apiKey) menuItem(it, t('engineRows.clearApiKey'), 'clear-key', async () => { await api.clearKey(s.id); refresh(); });
      menuItem(it, t('engineRows.recheck'), 'recheck', () => refresh(true));
      menuItem(it, t('engineRows.docs'), 'docs', () => api.openDocs(s.id));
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
      for (const it of items.values()) paint(it);
      if (list && opts.onStatus) opts.onStatus(list);
    }

    api.onInstall((id, st) => { const it = items.get(id); if (dead || !it) return; it.s.install = st; paint(it); if (st && !st.running) refresh(); }); // 설치가 끝남(성공·실패) → 다시 확인 → 로그인 필요 또는 한 줄 오류
    document.addEventListener('click', closeMenus);
    refresh();
    return { refresh, destroy() { dead = true; for (const it of items.values()) clearInterval(it.poll); api.onInstall(null); document.removeEventListener('click', closeMenus); root.textContent = ''; root.classList.remove('eng-rows'); } };
  }

  g.AcoraEngineRows = { mount };
})(globalThis);
