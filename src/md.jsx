// 앱 공용 마크다운 (v9 D1·I·C3): 대화 글·위젯·md 글 칸·플러그인 소개·agent 소개가 같은 규칙을 읽는 한 곳
//   MD_PLUGINS = remark-gfm(취소선은 ~~ 둘만: ~ 하나 = 글자, '10~20분'이 줄 그어지지 않게) + <u>…</u> 밑줄 (다른 HTML은 지금처럼 글자)
//   CodeBlock = 코드 상자 + 복사 단추 (Claude 앱처럼). pre 부품으로 씀
import { useState } from 'react';
import remarkGfm from 'remark-gfm';
import { copyText } from './slots/awUtil.js';
import { IconCheck, IconCopy } from './slots/icons.jsx';
import './md.css';
import { t } from '../shared/i18n/index.mjs';

const U_OPEN = /^<u>$/i, U_CLOSE = /^<\/u>$/i;
// 같은 부모 안의 <u> … </u> 짝 = 밑줄 마디 (hName 'u'). 짝 없는 쪽은 그대로 (글자)
function underline() {
  const walk = (node) => {
    if (!Array.isArray(node.children)) return;
    const kids = node.children, out = [];
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      if (c.type === 'html' && U_OPEN.test(c.value)) {
        const j = kids.findIndex((d, k) => k > i && d.type === 'html' && U_CLOSE.test(d.value));
        if (j > i) { const inner = kids.slice(i + 1, j); inner.forEach(walk); out.push({ type: 'underline', children: inner, data: { hName: 'u' } }); i = j; continue; }
      }
      walk(c); out.push(c);
    }
    node.children = out;
  };
  return walk;
}
export const MD_PLUGINS = [[remarkGfm, { singleTilde: false }], underline];

const textOf = (n) => (n?.type === 'text' ? n.value : (n?.children || []).map(textOf).join(''));
export function CodeBlock({ node, children }) { return <CodeBox text={textOf(node)}>{children}</CodeBox>; }
// 코드 상자 하나 (글 + 복사 단추): 대화 코드 블록 · 단계의 보낸 내용·결과(v10 E5)가 같이 씀
export function CodeBox({ text, children }) {
  const [done, setDone] = useState(false);
  const copy = () => copyText(String(text || '').replace(/\n$/, '')).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => {});
  return (
    <div className="md-code" data-code-block>
      <pre>{children ?? text}</pre>
      <button type="button" className="ib md-copy" data-code-copy title={done ? t('md.copied') : t('common.copy')} aria-label={t('common.copy')} onClick={copy}>{done ? <IconCheck size={14} /> : <IconCopy size={14} />}</button>
    </div>
  );
}
