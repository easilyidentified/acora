// 시험 전용 가짜 Claude Code CLI (플러그인 화면, server/plugins.mjs). tests/fake-claude.mjs가 첫 인자 'plugin'·'mcp'면 이 파일로 넘김
// 진짜 설정은 안 건드림: 상태는 FAKE_CLAUDE_PLUGINS(JSON 파일)에만. 없으면 매번 처음 상태
// FAKE_CLAUDE_PLUGINS_LOG: 실행마다 { argv, start, end } 한 줄 (대기열 시험: 바꾸는 명령이 겹치지 않는지)
// FAKE_CLAUDE_DELAY_MS: 바꾸는 명령을 그만큼 늦춤
// 답하는 명령: plugin list [--json] [--available] · plugin enable|disable|install|uninstall <id> · plugin marketplace list [--json]|add <src>|remove <name>
//              mcp list · mcp add --transport t -s user <name> <url> · mcp remove <name>
import fs from 'node:fs';

const FILE = process.env.FAKE_CLAUDE_PLUGINS || '';
const INIT = () => ({
  plugins: [
    { id: 'alpha@acme', version: '1.0.0', scope: 'user', enabled: true, mcpServers: { alpha: { type: 'http', url: 'https://alpha.example.com/mcp' } } },
    { id: 'beta@acme', version: '0.2.0', scope: 'user', enabled: false },
    { id: 'gamma@synced', version: '1.0.0', scope: 'synced', enabled: true },
  ],
  marketplaces: [{ name: 'acme', source: 'github', repo: 'acme/plugins' }],
  mcp: [{ name: 'docs', target: 'https://docs.example.com/mcp (HTTP)', status: '✔ Connected' }],
  available: [
    { pluginId: 'delta@acme', name: 'delta', description: 'Delta tools', marketplaceName: 'acme', installCount: 50 },
    { pluginId: 'epsilon@acme', name: 'epsilon', description: 'Epsilon writer', marketplaceName: 'acme', installCount: 7 },
    { pluginId: 'alpha@acme', name: 'alpha', description: 'Alpha', marketplaceName: 'acme', installCount: 99 },
  ],
});
const load = () => { if (!FILE) return INIT(); for (let i = 0; i < 3; i++) { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return INIT(); } } return INIT(); };
const save = (s) => { if (FILE) fs.writeFileSync(FILE, JSON.stringify(s)); };
const out = (t) => fs.writeSync(1, t + '\n');
const errOut = (t) => fs.writeSync(2, t + '\n');
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function runCli(argv) {
  const start = Date.now();
  const s = load();
  const has = (f) => argv.includes(f);
  const pos = argv.filter((a, i) => !a.startsWith('-') && !['-s', '--scope', '--transport', '-t'].includes(argv[i - 1])); // 옵션 값 뺀 위치 인자
  const [a0, a1, a2] = pos;
  let code = 0;
  const mutate = (fn) => { if (+process.env.FAKE_CLAUDE_DELAY_MS) sleep(+process.env.FAKE_CLAUDE_DELAY_MS); const r = fn(); if (r) { errOut(r); code = 1; } else save(s); };
  const plugin = (id) => s.plugins.find((p) => p.id === id);
  if (a0 === 'plugin' && a1 === 'list') {
    if (has('--available')) out(JSON.stringify({ installed: s.plugins, available: s.available }, null, 2));
    else if (has('--json')) out(JSON.stringify(s.plugins, null, 2));
    else out('Installed plugins:\n\n' + s.plugins.map((p) => `  ❯ ${p.id}\n    Version: ${p.version}\n    Scope: ${p.scope}\n    Status: ${p.enabled ? '✔ enabled' : '✘ disabled'}\n`).join('\n'));
  } else if (a0 === 'plugin' && (a1 === 'enable' || a1 === 'disable')) {
    mutate(() => { const p = plugin(a2); if (!p) return `Plugin "${a2}" not found`; p.enabled = a1 === 'enable'; });
    if (!code) out(`Successfully ${a1}d plugin: ${a2}`);
  } else if (a0 === 'plugin' && (a1 === 'install' || a1 === 'i')) {
    mutate(() => { const av = s.available.find((x) => x.pluginId === a2); if (!av) return `Plugin "${a2}" not found in any marketplace`; if (plugin(a2)) return `Plugin "${a2}" is already installed`;
      s.plugins.push({ id: a2, version: '1.0.0', scope: 'user', enabled: true }); });
    if (!code) out(`Successfully installed plugin: ${a2}`);
  } else if (a0 === 'plugin' && (a1 === 'uninstall' || a1 === 'remove')) {
    mutate(() => { if (!plugin(a2)) return `Plugin "${a2}" is not installed`; s.plugins = s.plugins.filter((p) => p.id !== a2); });
  } else if (a0 === 'plugin' && a1 === 'marketplace') {
    const [, , sub, arg] = pos;
    if (sub === 'list') out(JSON.stringify(s.marketplaces, null, 2));
    else if (sub === 'add') mutate(() => {
      const name = arg.replace(/\.git$/, '').split('/').pop();
      if (s.marketplaces.some((m) => m.name === name)) return `Marketplace '${name}' already exists`;
      s.marketplaces.push(/^https:/.test(arg) ? { name, source: 'git', url: arg } : { name, source: 'github', repo: arg });
      s.available.push({ pluginId: `tool@${name}`, name: 'tool', description: 'From ' + name, marketplaceName: name, installCount: 1 });
    });
    else if (sub === 'remove' || sub === 'rm') mutate(() => { if (!s.marketplaces.some((m) => m.name === arg)) return `Marketplace '${arg}' not found`; s.marketplaces = s.marketplaces.filter((m) => m.name !== arg); });
    else { errOut('unknown command'); code = 1; }
  } else if (a0 === 'mcp' && a1 === 'list') {
    out('Checking MCP server health…\n');
    for (const m of [{ name: 'claude.ai Gmail', target: 'https://gmailmcp.googleapis.com/mcp/v1', status: '✔ Connected' }, { name: 'plugin:alpha:alpha', target: 'https://alpha.example.com/mcp (HTTP)', status: '! Needs authentication' }, ...s.mcp])
      out(`${m.name}: ${m.target} - ${m.status}`);
  } else if (a0 === 'mcp' && a1 === 'add') {
    const t = argv[argv.indexOf('--transport') + 1] || 'stdio', [, , name, url] = pos;
    mutate(() => { if (s.mcp.some((m) => m.name === name)) return `MCP server ${name} already exists`; s.mcp.push({ name, target: `${url} (${t.toUpperCase()})`, status: '✔ Connected' }); });
  } else if (a0 === 'mcp' && a1 === 'remove') {
    mutate(() => { if (!s.mcp.some((m) => m.name === a2)) return `No MCP server found with name: ${a2}`; s.mcp = s.mcp.filter((m) => m.name !== a2); });
  } else { errOut('unknown command: ' + argv.join(' ')); code = 1; }
  if (process.env.FAKE_CLAUDE_PLUGINS_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_PLUGINS_LOG, JSON.stringify({ argv, start, end: Date.now() }) + '\n');
  process.exit(code);
}
