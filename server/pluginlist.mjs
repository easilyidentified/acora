// Plugins '사용 중' 목록 한 벌: 엔진마다 읽은 것(번역기 inventory) + Acora에서 추가한 것(capabilities)을 합침. 읽기만 함 (서버·파일 없음, 시험 = tests/caps_engine.mjs)
// 한 줄로 묶기 (시안 8번 장)
//   같은 플러그인(이름@마켓) · 같은 원본 폴더를 가리키는 스킬 → 한 줄, 엔진 라벨 여럿
//   이름만 같음 → 따로
// 커넥터 줄 = 엔진이 알려 준 것 그대로 (읽기만, 12-01 단순화): 엔진마다 · 항목마다 한 줄 (계정 커넥터 · 내 MCP · 플러그인이 준 MCP). 같은 서비스·같은 주소여도 묶거나 숨기지 않음
//   스위치 (v19 U2) = 엔진이 서버 이름을 알려 준 줄만: toggle [{target: 엔진, kind:'connector', id: 서버 이름}] → 끄기 = 그 서버 통째 금지 규칙 (capabilities setServerOff, 엔진 자체 설정은 안 바꿈). on = 그 규칙이 없음
//   엔진 켜기 칸 (번역기 options, 예 Claude in Chrome) = origin 'option' 줄: toggle kind 'option' (값 = 앱 설정 engineOpts, 설정 화면 스위치와 같은 값). 그 칸이 붙이는 서버(o.server) 줄은 따로 안 보이고 상태만 이 줄에
//   관리는 엔진 앱에서: manage = {label(엔진), url, title} (계정 커넥터 = 계정 화면 account.url · MCP = 그 엔진의 안내 mcpManage.url, 번역기가 알려 줌). 상태 = 엔진이 알려 준 값
//   전에 Acora에서 추가한 MCP(capabilities mcp.json에 남은 것) = origin 'acora' 줄, remove = {action:'mcp-remove', name} (지우기만. 지울 때까지 대화에는 전처럼 들어감)
// 켜고 끄기 적는 곳 (원본 하나) = toggle:[{target, kind, id}]  (플러그인 묶음만)
//   엔진 쪽에서 받은 것 → target = 엔진 id (번역기 setEnabled = 엔진 자체 설정) · Acora에서 추가한 것 → target 'acora' (capabilities, 모든 엔진에 같이)
//   계정 소유(계정에서 온 플러그인·스킬) → toggle 없음, manage = {label, url} (계정에서 관리)
//   엔진에 켜고 끄는 명령이 없는 것(개인 제작 스킬) → toggle 없음
// 다른 모델에서도 쓰기 (R5): 한 엔진의 개인 제작 스킬 줄에 link = { path, engines:[{id, on}] } (그 스킬이 없는 설치된 엔진들. on = 가리켜서 같이 쓰는 중 = capabilities links). 설치된 엔진이 하나면 없음
//   linked = 가리켜서 쓰는 엔진 id들 (라벨을 점선으로)
//   플러그인 스킬 줄은 스위치 없음 (묶음 머리에 하나)
// 엔진에 든 것(source 'builtin')은 목록에 넣지 않음 (보여 줄 내용이 없음)
//
// mergeInUse({ acora, engines, updates, curated, links }) → { engines, items, plugins }
//   acora = server/plugins.mjs list() · engines = [{ id, label, installed, account, mcpManage, caps:{mcp, skills}, inv(번역기 inventory 결과)|null, error, options?(번역기 켜기 칸), opts?(그 값 {key: true}), rule?(서버 이름 → 금지 규칙 이름) }]
//   off(rule) = 그 규칙으로 꺼 둔 서버인지 (capabilities serverOff)
//   커넥터 줄 tools = 엔진이 그 줄에 준 도구 그대로 (번역기의 '마지막 결과 파일', 12-02 C3) · 플러그인이 준 커넥터 줄 description = 그 플러그인 설명
//   curated = 추천 커넥터 목록 (shared/connectors.json items): 계정 커넥터 줄의 설명은 여기서 (엔진은 이름·상태만 알려 줌)
//   links = capabilities links() [{kind:'skill', path, engines}] ·
//   updates = 새 판이 있는 Acora 플러그인 이름들 (둘러보기 목록과 비교, Q2)
//   items:[{ key, kind:'connector'|'skill', name, description, origin:'account'|'user'|'plugin'|'acora'|'personal', plugin:{key, name}|null, engines:[id], enabled, on, status, error,
//            url, command, local, path, toggle, manage, remove:{action, name}|null, service(계정 커넥터의 서비스 이름), link:{path, engines:[{id, on}]}|null, linked:[id], tools:[{name, description}] }]
//   plugins:[{ key, id, name, version, description, origin:'acora'|'engine'|'account', source, engines, enabled, mcp:[{name, url?, command?}], skills:[이름], only:{commands, hooks, agents, mcp(Acora 것: 넣지 않은 커넥터 수)}, toggle, manage, remove, update, catalogKey(Acora 것: 둘러보기에서 넣었으면 그 항목 key = 새 판으로 올릴 때 씀) }]
import { t } from '../shared/i18n/index.mjs';
const norm = (p) => String(p || '').replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase();
const uniq = (xs) => [...new Set(xs)];
const ORDER = { option: -1, account: 0, user: 1, personal: 1, acora: 2, plugin: 3 };
const byOrder = (a, b) => (ORDER[a.origin] - ORDER[b.origin]) || a.name.localeCompare(b.name);

export function mergeInUse({ acora, engines = [], updates = new Set(), curated = [], links = [], off = () => false }) {
  const about = new Map(curated.map((c) => [String(c.name).toLowerCase(), c.description || '']));
  const items = new Map(), plugins = new Map();
  const live = engines.filter((e) => e.installed);
  const put = (map, key, make, merge) => { const cur = map.get(key); if (cur) merge(cur); else map.set(key, make()); };
  const base = { description: '', plugin: null, status: null, error: '', url: '', command: '', local: false, path: '', toggle: null, manage: null, remove: null, link: null, linked: [], tools: [] };

  for (const e of live) {
    const inv = e.inv; if (!inv) continue;
    const manage = e.account ? { label: e.account.label, url: e.account.url } : null;
    // 커넥터 줄의 [<엔진>에서 관리]: 계정 것 = 계정 화면 · MCP = 그 엔진의 안내 (엔진이 알려 준 곳이 없으면 버튼 없음)
    const inAccount = e.account ? { label: e.label, url: e.account.url, title: t('pluginlist.manageInAccount', { label: e.account.label }) } : null;
    const inEngine = e.mcpManage ? { label: e.label, url: e.mcpManage.url, title: e.mcpManage.title } : null;
    const shown = new Map((inv.plugins || []).filter((p) => p.source !== 'builtin').map((p) => [p.id, p]));
    for (const p of shown.values()) {
      const account = p.source === 'synced', tg = account ? [] : [{ target: e.id, kind: 'plugin', id: p.id }];
      put(plugins, `plugin:${p.id}`, () => ({ key: `plugin:${p.id}`, id: p.id, name: p.name, version: p.version || '', description: p.description || '', origin: account ? 'account' : 'engine', source: p.id.split('@')[1] || '',
        engines: [e.id], enabled: p.enabled, mcp: p.mcp || [], skills: p.skills || [], only: p.only || {}, toggle: tg.length ? tg : null, manage: account ? manage : null, remove: null, update: false }),
      (cur) => { cur.engines = uniq([...cur.engines, e.id]); cur.enabled = cur.enabled && p.enabled; if (cur.toggle) cur.toggle.push(...tg); });
    }
    const pref = (origin) => { const id = String(origin).startsWith('plugin:') ? origin.slice(7) : null; return id ? shown.get(id) || { id, name: id.split('@')[0], enabled: true, source: 'user' } : null; };
    // 커넥터 스위치 (v19 U2): 서버 이름을 아는 줄만. 꺼짐 = 그 서버 금지 규칙이 있음
    const rule = e.rule || ((s) => `mcp__${s}`), sw = (server) => (server ? { toggle: [{ target: e.id, kind: 'connector', id: server }], off: off(rule(server)) } : { toggle: null, off: false });
    const optServers = new Map((e.options || []).filter((o) => o.server).map((o) => [o.server, o]));
    for (const o of e.options || []) { // 엔진 켜기 칸 = 줄 하나 (그 칸이 붙이는 서버의 상태를 같이)
      const key = `opt:${e.id}:${o.key}`, on = e.opts?.[o.key] === true, line = on && o.server ? (inv.mcp || []).find((m) => m.server === o.server) : null;
      items.set(key, { ...base, key, kind: 'connector', name: o.label, origin: 'option', engines: [e.id], enabled: on, on, status: line?.status || null, error: line?.error || '', toggle: [{ target: e.id, kind: 'option', id: o.key }], tools: line?.tools || [] });
    }
    for (const c of inv.connectors || []) {
      const key = `conn:${e.id}:${c.name.toLowerCase()}`, s = sw(c.server);
      items.set(key, { ...base, key, kind: 'connector', name: c.name, service: c.service, description: about.get(c.service.toLowerCase()) || '', origin: 'account', engines: [e.id], enabled: !s.off, on: !s.off, status: c.status, error: c.error || '', manage: inAccount, toggle: s.toggle, tools: c.tools || [] });
    }
    for (const m of inv.mcp || []) {
      if (m.server && optServers.has(m.server)) continue; // 켜기 칸이 붙인 서버 = 위 켜기 칸 줄
      const p = pref(m.origin);
      if (p && !shown.has(p.id) && (inv.plugins || []).some((x) => x.id === p.id)) continue; // 엔진에 든 플러그인의 서버
      const key = `mcp:${e.id}:${p ? `plugin:${p.id}:` : ''}${m.name}`, s = sw(m.server);
      const on = (p ? p.enabled : m.enabled !== false) && !s.off; // 내 MCP = 엔진 설정에서 꺼 둔 서버는 꺼짐으로 (엔진이 알려 줄 때만)
      items.set(key, { ...base, key, kind: 'connector', name: m.name, description: p?.description || '', origin: p ? 'plugin' : 'user', plugin: p ? { key: `plugin:${p.id}`, name: p.name } : null, engines: [e.id], enabled: on, on,
        status: m.status || 'unknown', error: m.error || '', url: m.url || '', command: m.command || '', local: !m.url && !!m.command, manage: p?.source === 'synced' ? inAccount : inEngine, toggle: (p ? p.enabled : m.enabled !== false) ? s.toggle : null, tools: m.tools || [] });
    }
    for (const s of inv.skills || []) {
      const p = pref(s.origin), key = `skill:${norm(s.path)}`;
      if (p && !shown.has(p.id)) continue;
      put(items, key, () => ({ ...base, key, kind: 'skill', name: s.name, description: s.description || '', origin: p ? 'plugin' : s.origin === 'synced' ? 'account' : 'personal', plugin: p ? { key: `plugin:${p.id}`, name: p.name } : null,
        engines: [e.id], enabled: p ? p.enabled : true, on: p ? p.enabled : true, path: s.path, manage: s.origin === 'synced' || p?.source === 'synced' ? manage : null }),
      (cur) => { cur.engines = uniq([...cur.engines, e.id]); });
    }
  }

  // Acora에서 추가한 것: 그 종류를 받을 수 있는 설치된 엔진 모두에 들어감
  const engOf = (k) => live.filter((e) => e.caps?.[k] !== false).map((e) => e.id);
  // 다른 모델에서도 쓰기: 개인 제작 스킬 줄마다 그 스킬이 없는 엔진들 (+ 지금 가리키는 중인지)
  const linkOn = new Map(links.filter((l) => l.kind === 'skill').map((l) => [norm(l.path), l.engines]));
  for (const it of items.values()) {
    if (it.kind !== 'skill' || it.origin !== 'personal') continue;
    const others = engOf('skills').filter((id) => !it.engines.includes(id)); if (!others.length) continue;
    const on = linkOn.get(norm(it.path)) || [];
    it.link = { path: it.path, engines: others.map((id) => ({ id, on: on.includes(id) })) }; it.linked = others.filter((id) => on.includes(id));
  }
  const tAcora = (kind, id) => [{ target: 'acora', kind, id }];
  for (const p of acora.plugins || []) {
    const key = `plugin:acora:${p.name}`, mcp = (acora.mcp || []).filter((m) => m.plugin === p.name);
    plugins.set(key, { key, id: p.name, name: p.name, version: p.version || '', description: p.description || '', origin: 'acora', source: p.source || '', engines: uniq([...engOf('mcp'), ...engOf('skills')]), enabled: p.enabled,
      mcp: mcp.map((m) => ({ name: m.name, [m.type === 'stdio' ? 'command' : 'url']: m.target })), skills: p.skills || [], only: { commands: p.skipped?.commands || 0, hooks: p.skipped?.hooks || 0, agents: p.skipped?.agents || 0, mcp: p.skipped?.mcp || 0 },
      toggle: tAcora('plugin', p.name), manage: null, remove: { action: 'plugin-remove', name: p.name }, update: updates.has(p.name), catalogKey: p.catalog ? `cat:${p.catalog.engine}:${p.catalog.id}` : '' });
  }
  for (const m of acora.mcp || []) { // 전에 Acora에서 추가한 MCP: 지우기만
    const key = `mcp:acora:${m.name}`;
    items.set(key, { ...base, key, kind: 'connector', name: m.name, origin: 'acora', plugin: m.plugin ? { key: `plugin:acora:${m.plugin}`, name: m.plugin } : null, engines: engOf('mcp'), enabled: m.enabled, on: m.enabled,
      url: m.type === 'stdio' ? '' : m.target, command: m.type === 'stdio' ? m.target : '', local: m.type === 'stdio', remove: { action: 'mcp-remove', name: m.name } });
  }
  for (const s of acora.skills || []) {
    const key = `skill:acora:${s.dir}`;
    items.set(key, { ...base, key, kind: 'skill', name: s.name, description: s.description || '', origin: 'acora', plugin: s.plugin ? { key: `plugin:acora:${s.plugin}`, name: s.plugin } : null, engines: engOf('skills'), enabled: s.enabled, on: s.enabled });
  }

  return {
    engines: engines.map((e) => ({ id: e.id, label: e.label, installed: !!e.installed, account: e.account || null, error: e.error || '', checkedAt: e.inv?.checkedAt || null, checking: !!e.inv?.checking })),
    items: [...items.values()].sort(byOrder),
    plugins: [...plugins.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

// ---------- 둘러보기 (Q2) ----------
// 새 판이 있는 Acora 플러그인 이름들: 넣을 때 적어 둔 catalog {engine, id, rev}와 지금 엔진 마켓 목록의 rev(버전 또는 커밋)가 다름
export function updatesOf(acoraPlugins = [], catalogs = []) {
  const out = new Set();
  for (const p of acoraPlugins) {
    const c = p.catalog; if (!c?.rev) continue;
    const e = catalogs.find((x) => x.engine.id === c.engine)?.items.find((i) => i.id === c.id);
    if (e?.rev && e.rev !== c.rev) out.add(p.name);
  }
  return out;
}
// 둘러볼 것 한 벌 = 엔진 마켓(번역기 catalog) + 공식 MCP 레지스트리 + 앱에 든 추천 커넥터. 이미 쓰는 것은 뺌
//   Acora에 넣는 것은 플러그인(스킬)만. 커넥터 = 계정 화면에서 연결 · 레지스트리 MCP = 알려 주기만 (저장소·홈페이지로 나감, 추가는 엔진에서)
//   catalogs = [{ engine:{id, label}, items }] · registry = server/mcpregistry.mjs items · curated = shared/connectors.json items · engines·inuse = mergeInUse 결과
//   순서: 엔진 공식 마켓(많이 받은 순) · 추천 커넥터 · 레지스트리를 번갈아, 그 밖의 마켓은 뒤. kind 'connector' = 추천 커넥터 + 레지스트리 · 'skill' = 플러그인
//   → { items:[{ key, kind:'plugin'|'mcp'|'connector', name, description, from, version, url, link, addable, connect:[{engine, label, url}]? }], total }
export function browseList({ catalogs = [], registry = [], curated = [], inuse, q = '', kind = 'all', limit = 12 }) {
  const qs = String(q).trim().toLowerCase(), hit = (x) => !qs || [x.name, x.description, x.from].some((s) => String(s || '').toLowerCase().includes(qs));
  const pluginIds = new Set(inuse.plugins.filter((p) => p.origin !== 'acora').map((p) => p.id)), acoraNames = new Set(inuse.plugins.filter((p) => p.origin === 'acora').map((p) => p.name));
  const urls = new Set(inuse.items.map((x) => x.url).filter(Boolean)), services = new Set(inuse.items.filter((x) => x.service).map((x) => x.service.toLowerCase()));
  const accounts = inuse.engines.filter((e) => e.installed && e.account);
  const seen = new Set();
  const plug = catalogs.flatMap(({ engine, items }) => items.filter((i) => !pluginIds.has(i.id) && !acoraNames.has(i.name)).map((i) => ({ official: !!i.official, installs: i.installs || 0, same: `${i.name}|${i.link || i.id}`,
    out: { key: `cat:${engine.id}:${i.id}`, kind: 'plugin', name: i.name, description: i.description || '', from: i.official ? t('pluginlist.official', { label: engine.label }) : i.market, version: i.version || '', url: '', link: i.link || '', addable: !!i.source } })))
    .sort((a, b) => (b.official - a.official) || (b.installs - a.installs))
    .filter((x) => (seen.has(x.same) ? false : (seen.add(x.same), true)) && hit(x.out)); // 같은 플러그인이 여러 마켓에 있으면 앞의 것 하나
  const cur = curated.filter((c) => !services.has(c.name.toLowerCase())).map((c) => ({ key: `cur:${c.id}`, kind: 'connector', name: c.name, description: c.description || '', from: '', version: '', url: '', link: '', addable: false,
    connect: accounts.map((e) => ({ engine: e.id, label: e.account.label, url: c.links?.[e.id] || e.account.url })) })).filter((x) => x.connect.length && hit(x));
  const reg = registry.filter((s) => !urls.has(s.url)).map((s) => ({ key: `reg:${s.id}`, kind: 'mcp', name: s.title, description: s.description || '', from: t('pluginlist.officialRegistry'), version: s.version || '', url: s.url, link: s.link || '', addable: false })).filter(hit);
  const official = plug.filter((x) => x.official).map((x) => x.out), other = plug.filter((x) => !x.official).map((x) => x.out);
  const weave = (...lists) => { const out = []; for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]); return out; };
  const all = kind === 'connector' ? [...cur, ...reg] : kind === 'skill' ? [...official, ...other] : [...weave(official, cur, reg), ...other];
  return { items: all.slice(0, Math.max(1, Math.min(200, +limit || 12))), total: all.length };
}
