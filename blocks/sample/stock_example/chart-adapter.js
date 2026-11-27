// 어댑터 (직접 작성본): safaritrader/lightweight-chart-plugin 예시 앱을 고치지 않고 보드와 연결
// 입력 setData {code, name, note, bars:[{time:'YYYY-MM-DD', open, high, low, close}]} → 그 시세로 차트를 다시 그림
// 앱의 전역 이름 chart · series · lcp 는 앱 <script>의 맨 위 const·let (다른 스크립트에서 이름으로 씀). 어댑터가 먼저 실행되므로 load 뒤·입력 때 찾음
(function () {
  function fit() { // 앱은 1000×500 고정 → 칸 크기에 맞춤
    try {
      var w = window.innerWidth, h = window.innerHeight, box = document.getElementById('chartContainer'), el = document.getElementById('chart');
      box.style.width = w + 'px'; box.style.height = h + 'px'; el.style.height = h + 'px';
      chart.applyOptions({ width: w, height: h });
    } catch (e) { /* 앱이 아직 없음 */ }
  }
  window.addEventListener('load', function () { fit(); window.addEventListener('resize', fit); });
  function label(text) {
    var d = document.getElementById('acora-label');
    if (!d) { d = document.createElement('div'); d.id = 'acora-label'; d.style.cssText = 'position:fixed;left:8px;top:6px;z-index:2147483647;color:#fff;font:600 12px system-ui,sans-serif;background:rgba(0,0,0,.45);padding:2px 8px;border-radius:6px;pointer-events:none'; document.body.appendChild(d); }
    d.textContent = text;
  }
  Acora.on('setData', function (p) {
    // 예시 앱의 그림 표시(사각형·원·세션·거래량 분포)는 예시 시세용이라 비움
    try { lcp.rectangles = []; lcp.circles = []; lcp.sessions = []; lcp.volume_data = []; } catch (e) { /* 없음 */ }
    series.setData(p.bars.map(function (b) { return { time: b.time, open: +b.open, high: +b.high, low: +b.low, close: +b.close }; }));
    chart.timeScale().fitContent();
    document.body.dataset.symbol = p.code || '';
    label([p.code, p.name, p.note].filter(Boolean).join(' · '));
  });
})();
