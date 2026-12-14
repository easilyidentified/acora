// 설정 'AI 엔진' 엔진 줄이 안 잘리는지 재는 식 (settings_ui W8 = 한국어 · i18n_ui L14 = 영어가 같이 씀). P = 엔진 줄 상자 선택자
//   모델·생각 깊이 칸: 지금 너비 >= 글자 폭 그대로일 때 너비 (같은 칸을 width auto로 잰 값) · 엔진 이름 안 잘림 · 카드 밖으로 안 넘침
//   → '' (다 맞음) 또는 어긋난 곳 (예 'claude 칸 116<166')
export const engFit = (P) => `(() => { const out = [];
  for (const row of document.querySelectorAll('${P} [data-engine]')) {
    const id = row.dataset.engine;
    for (const s of row.querySelectorAll('.eng-slot:not([hidden]) select')) {
      const c = s.cloneNode(true); c.style.cssText = 'position:absolute;visibility:hidden;width:auto;min-width:0;max-width:none'; s.parentNode.append(c);
      const need = c.offsetWidth; c.remove();
      if (s.offsetWidth < need) out.push(id + ' 칸 ' + s.offsetWidth + '<' + need);
    }
    const nm = row.querySelector('.eng-nm'), card = row.querySelector('.eng-card');
    if (nm.scrollWidth > nm.clientWidth) out.push(id + ' 이름');
    if (card.scrollWidth > card.clientWidth) out.push(id + ' 카드');
  }
  return out.join(' · '); })()`;
