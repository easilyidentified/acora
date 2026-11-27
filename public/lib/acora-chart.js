/* acora-chart.js — Chart.js 기본값을 Acora 아티팩트 모양으로 (글꼴·8색 순서·격자·범례·툴팁·테마)
   쓰는 법: <script src="/lib/chart.umd.js"></script><script src="/lib/acora-chart.js"></script> 뒤에 new Chart(...)
   - 색을 주지 않은 계열에 8색을 순서대로 넣음 (pie·doughnut은 칸마다). 색을 직접 준 계열은 그대로
   - <html data-theme> 이 바뀌면 다시 그림. AcoraChart.color(i) = i번째 색 (0부터), AcoraChart.token('--tx') = 토큰 값 */
(function () {
  var C = window.Chart;
  if (!C) return;
  var PAL = {
    dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'],
    light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
  };
  var INK = {
    dark: { tx: '#dcdcdf', tx2: '#b0b0b6', tx3: '#8e8e96', line: '#3a3a3e', bg: '#2b2b2e', bg2: '#323235' },
    light: { tx: '#18181b', tx2: '#52525b', tx3: '#71717a', line: '#e4e4e7', bg: '#ffffff', bg2: '#f7f7f8' },
  };
  var theme = function () { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; };
  var color = function (i) { var p = PAL[theme()]; return p[i % p.length]; };
  var token = function (name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); };

  function apply() {
    var k = INK[theme()], d = C.defaults;
    d.font.family = "'Pretendard', 'Malgun Gothic', system-ui, sans-serif";
    d.font.size = 12;
    d.color = k.tx2;
    d.borderColor = k.line;
    d.maintainAspectRatio = false;
    d.animation.duration = 300;
    if (d.plugins.colors) d.plugins.colors.enabled = false; // Chart.js 내장 색 대신 아래 acoraColors
    d.scale.grid.color = k.line;
    d.scale.grid.drawTicks = false;
    d.scale.border.display = false;
    d.scale.ticks.color = k.tx3;
    d.scale.ticks.padding = 6;
    d.plugins.legend.labels.color = k.tx2;
    d.plugins.legend.labels.usePointStyle = true;
    d.plugins.legend.labels.boxWidth = 8;
    d.plugins.legend.labels.boxHeight = 8;
    d.plugins.legend.align = 'start';
    d.plugins.tooltip.backgroundColor = k.bg2;
    d.plugins.tooltip.titleColor = k.tx;
    d.plugins.tooltip.bodyColor = k.tx2;
    d.plugins.tooltip.borderColor = k.line;
    d.plugins.tooltip.borderWidth = 1;
    d.plugins.tooltip.cornerRadius = 8;
    d.plugins.tooltip.padding = 10;
    d.plugins.tooltip.boxPadding = 4;
    d.plugins.tooltip.usePointStyle = true;
    d.elements.bar.borderRadius = 4;
    d.elements.line.borderWidth = 2;
    d.elements.line.tension = 0;
    d.elements.point.radius = 3;
    d.elements.point.hoverRadius = 5;
    d.elements.arc.borderColor = k.bg;
    d.elements.arc.borderWidth = 2;
    d.datasets.bar.maxBarThickness = 24;
  }

  // 색을 주지 않은 계열에만 8색 순서. 우리가 넣은 색은 표시(_acora)해 두고 테마가 바뀌면 다시 넣음
  C.register({
    id: 'acoraColors',
    beforeUpdate: function (chart) {
      var type = chart.config.type;
      (chart.data.datasets || []).forEach(function (ds, i) {
        var mine = ds._acora;
        if (!mine && (ds.backgroundColor !== undefined || ds.borderColor !== undefined)) return;
        var t = ds.type || type;
        if (t === 'pie' || t === 'doughnut' || t === 'polarArea') {
          ds.backgroundColor = (chart.data.labels || []).map(function (_, j) { return color(j); });
        } else {
          ds.borderColor = color(i);
          ds.backgroundColor = color(i);
          ds.pointBackgroundColor = color(i);
        }
        Object.defineProperty(ds, '_acora', { value: true, enumerable: false, configurable: true });
      });
    },
  });

  apply();
  new MutationObserver(function () {
    apply();
    Object.values(C.instances || {}).forEach(function (ch) { // 이미 만든 차트도 새 테마 값으로
      ch.update();
    });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  window.AcoraChart = { color: color, palette: function () { return PAL[theme()].slice(); }, token: token, apply: apply };
})();
