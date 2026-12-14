// workflow 노드 아이콘 (노드 v2 N2): 이름 → SVG 길 (24 칸, 선). 저장 = node.icon (이름). 화면(src/slots/nodeIcons.js)·서버 AI 고르기(server/plansimple.mjs)가 같이 씀
export const ICONS = {
  doc: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6', contract: 'M14 3H6v18h12V7zM14 3v4h4M9 17l2-2 2 2 3-3',
  table: 'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14', list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  memo: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM9 8h6M9 12h4', report: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z', mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4', summary: 'M4 6h16M4 12h10M4 18h6',
  image: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4', calendar: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  money: 'M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6', person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
  folder: 'M3 6h6l2 2h10v11H3z', check: 'M20 6 9 17l-5-5', code: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  translate: 'M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 4-3 7-6 8M13 21l4-9 4 9M14.5 18h5',
  branch: 'M6 3v12M18 6a3 3 0 1 0 0 .01M6 18a3 3 0 1 0 0 .01M18 9c0 4-6 3-12 6',
};
// 모르는 이름·없음 = 종류 기본 (단계 doc · 갈래 branch)
export const iconOf = (node) => (Object.hasOwn(ICONS, node.icon || '') ? node.icon : node.kind === 'branch' ? 'branch' : 'doc');
