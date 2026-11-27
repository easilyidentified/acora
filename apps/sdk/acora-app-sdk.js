/* Acora 앱 SDK v0 (앱 규격 4절). 호스트에 부탁하는 통로 하나: {acora:2,id,method,params} → {acora:2,id,ok,result|error} · 호스트 알림 {acora:2,event,data}
   Acora.call(method, params) → Promise · Acora.on(event, fn) ('theme' · 'conv' · 'approval' · 'visibility')
   Acora.app.info() · Acora.ui.theme()/toast(text)/visible() · Acora.storage.get/set/list/remove · Acora.agent.list() · Acora.conv.create/send/list/messages/stop/rename · Acora.notify(title, body)
   부탁은 30초 안에 답이 없으면 Error('TIMEOUT') (call(method, params, {timeout:ms})로 바꿈). 앱 신원은 호스트가 붙임 (여기서 보내는 id·이름은 믿지 않음). 서버 API(/api/...)는 CSP로 막혀 있어 이 통로만 씀 */
(function () {
  if (window.Acora && window.Acora.v === 2) return;
  var P = window.parent, seq = 0, wait = {}, H = {}, vis = { visible: true, focused: true }, TMO = 30000;
  function call(method, params, opt) {
    return new Promise(function (resolve, reject) {
      var id = 'r' + (++seq), ms = opt && opt.timeout > 0 ? opt.timeout : TMO;
      var t = setTimeout(function () { if (!wait[id]) return; delete wait[id]; var er = new Error('TIMEOUT'); er.code = 'TIMEOUT'; reject(er); }, ms);
      wait[id] = { resolve: function (v) { clearTimeout(t); resolve(v); }, reject: function (x) { clearTimeout(t); reject(x); } };
      P.postMessage({ acora: 2, id: id, method: String(method), params: params || {} }, '*');
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== P) return; var d = e.data; if (!d || d.acora !== 2) return;
    if (d.event === 'visibility' && d.data) vis = { visible: !!d.data.visible, focused: !!d.data.focused };
    if (d.event) { (H[d.event] || []).forEach(function (f) { try { f(d.data); } catch (x) { console.error(x); } }); return; }
    var w = wait[d.id]; if (!w) return; delete wait[d.id];
    if (d.ok) w.resolve(d.result);
    else { var er = new Error((d.error && d.error.message) || 'ERROR'); er.code = (d.error && d.error.code) || 'ERROR'; w.reject(er); }
  });
  window.Acora = {
    v: 2,
    call: call,
    on: function (event, fn) { (H[event] = H[event] || []).push(fn); return function () { H[event] = (H[event] || []).filter(function (f) { return f !== fn; }); }; },
    app: { info: function () { return call('app.info'); } },
    ui: { theme: function () { return call('ui.theme'); }, toast: function (text) { return call('ui.toast', { text: String(text) }); }, visible: function () { return vis.visible; } },
    storage: {
      get: function (key) { return call('storage.get', { key: key }).then(function (r) { return r.value; }); },
      set: function (key, value) { return call('storage.set', { key: key, value: value }); },
      list: function () { return call('storage.list').then(function (r) { return r.keys; }); },
      remove: function (key) { return call('storage.remove', { key: key }); }
    },
    agent: { list: function () { return call('agent.list').then(function (r) { return r.agents; }); } },
    conv: {
      create: function (o) { o = o || {}; return call('conv.create', { agentId: o.agentId, title: o.title }).then(function (r) { return r.conv; }); },
      send: function (convId, text, opt) { return call('conv.send', { convId: convId, text: text }, opt); },
      list: function (o) { return call('conv.list', { agentId: o && o.agentId }).then(function (r) { return r.convs; }); },
      messages: function (convId) { return call('conv.messages', { convId: convId }); },
      stop: function (convId) { return call('conv.stop', { convId: convId }); },
      rename: function (convId, title) { return call('conv.rename', { convId: convId, title: title }).then(function (r) { return r.conv; }); }
    },
    notify: function (title, body) { return call('notify', { title: title, body: body }); }
  };
})();
