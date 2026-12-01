import React, { useMemo, useState } from 'react';
import { parseWidget } from './parse.js';
import WidgetView, { WIDGET_META } from './Widget.jsx';
import { IconCode } from '../slots/icons.jsx';

/**
 * 채팅 속 ```widget 카드: 머리(종류 아이콘·제목 · '코드') + 본문(WidgetView)
 * - '보드에 올리기'는 보드와 함께 2026-11-28 제거
 * - JSON 오류·모르는 종류 → 코드 그대로 + 한 줄 오류 (data-widget-error)
 */
// bare (H1): 생성형 UI 블록용 — 테두리·머리 없이 내용만, 머리(코드)는 마우스를 올릴 때만
export default function WidgetCard({ raw, as, bare = false }) {
  const parsed = useMemo(() => parseWidget(raw), [raw]);
  const [code, setCode] = useState(false);

  if (parsed.error) {
    return (
      <div className="cm-wg cm-wg-bad" data-widget-error>
        <div className="cm-art-err">위젯을 그리지 못했어요: {parsed.error}</div>
        <pre className="cm-art-code"><code>{raw}</code></pre>
      </div>
    );
  }
  const w = parsed.widget, [label, Icon] = WIDGET_META[w.type], title = w.title || label;

  return (
    <div className={`cm-wg ${bare ? 'bare' : ''}`} data-widget={w.type}>
      <div className="cm-art-bar">
        <Icon size={14} />
        <b className="cm-art-title" title={title}>{title}</b>
        <button className={`cm-tb ${code ? 'on' : ''}`} data-wg-code aria-pressed={code} title="위젯 코드 보기" onClick={() => setCode((c) => !c)}><IconCode size={13} />코드</button>
      </div>
      {code ? <pre className="cm-art-code"><code>{raw}</code></pre> : <WidgetView widget={w} as={as} />}
    </div>
  );
}
