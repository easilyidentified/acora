/* Acora 블록 SDK v0 (규격 2절). Acora.on(입력, fn) · Acora.emit(출력, 값) · Acora.settings · Acora.log(level, msg) · Acora.onSettings(fn) */
(function () {
  var P = window.parent, H = {}, S = [];
  function post(m) { m.acora = 1; P.postMessage(m, '*'); }
  var A = window.Acora = {
    settings: {}, theme: 'light', instanceId: null,
    on: function (name, fn) { (H[name] = H[name] || []).push(fn); },
    emit: function (name, payload) { post({ type: 'output', name: name, payload: payload }); },
    log: function (level, msg) { post({ type: 'log', level: level, msg: String(msg) }); },
    onSettings: function (fn) { S.push(fn); }
  };
  window.addEventListener('message', function (e) {
    if (e.source !== P) return; var d = e.data; if (!d || d.acora !== 1) return;
    if (d.type === 'init') { A.instanceId = d.instanceId; A.settings = d.settings || {}; A.theme = d.theme || 'light'; S.forEach(function (f) { f(A.settings); }); post({ type: 'ready' }); }
    else if (d.type === 'settings') { A.settings = d.settings || {}; S.forEach(function (f) { f(A.settings); }); }
    else if (d.type === 'input') (H[d.name] || []).forEach(function (f) { try { f(d.payload); } catch (x) { A.log('error', d.name + ': ' + x.message); } });
  });
  window.addEventListener('error', function (e) { if (!/ResizeObserver loop/.test(e.message)) A.log('error', e.message); }); // 브라우저의 무해한 크기 경고는 뺌
})();
