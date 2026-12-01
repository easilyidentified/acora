// 단축키 원본 하나 (M, 12-01): 앱 단축키의 조합 키 판정 · 툴팁 글자. Windows = Ctrl, Mac = Cmd(⌘)
// - modKey(e): 조합 키가 눌렸는지 = Ctrl 또는 Cmd (전부터 화면이 쓰던 e.ctrlKey || e.metaKey 그대로, Windows 동작 같음)
// - kbd('Ctrl+Shift+Z'): 툴팁·kbd 글자. Windows = 그대로 · Mac = '⌘⇧Z' (Ctrl+ → ⌘ · Shift+ → ⇧ · Alt+ → ⌥)
// - modLabel: 조합 키 이름 하나 ('Ctrl' | '⌘')
// Electron 메뉴 단축키는 CmdOrCtrl (desktop/main.cjs)
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform || navigator.platform || '');
export const modKey = (e) => !!(e && (e.ctrlKey || e.metaKey));
export const modLabel = isMac ? '⌘' : 'Ctrl';
export const kbd = (s) => (isMac ? String(s).replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥') : String(s));
