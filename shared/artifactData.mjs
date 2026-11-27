// 아티팩트 데이터 칸 도우미 Acora.data (docs/specs/batch-night-2.md [라]). 서버 /raw · 화면(대화 속 artifact 블록)이 같은 글을 문서 head 맨 앞에 넣음
//   cfg = {live:true}  : 아티팩트 보기 화면(DashboardTab) iframe. 부모 창에 postMessage로 묻고 부모가 API로 중계
//   cfg = {rows:[...]} : 읽기 전용(기본 앱에서 보기·보드 칸). window.__ACORA_DATA__ = rows, 쓰기는 오류
//   cfg = null         : 저장 안 된 대화 속 artifact 블록. get() = [], 쓰기는 오류
// 부모와 주고받는 말: 문서 → 부모 {acoraData:1, req:n, op:'get'|'add'|'update'|'remove', row?, id?}
//   부모 → 문서 {acoraData:1, res:n, value} 또는 {acoraData:1, res:n, error} · 바뀜 알림 {acoraData:1, change:true, rows}
// 보드 블록 도우미(Acora.on/emit)가 없는 화면에서 `window.Acora && Acora.on(...)`이 죽지 않게 빈 on/emit을 둠
export const DATA_OPS = ['get', 'add', 'update', 'remove'];

export function dataScript(cfg) {
  const c = JSON.stringify(cfg ?? null).replace(/</g, String.fromCharCode(92) + 'u003c'); // '<' 막기: 글 안의 </script>·<!-- 가 문서를 깨지 않게
  return `<script>/* Acora data */(function(){var C=${c};
var A=window.Acora=window.Acora||{};if(!A.on)A.on=function(){};if(!A.emit)A.emit=function(){};
var live=!!(C&&C.live),rows=C&&Array.isArray(C.rows)?C.rows:[],subs=[],wait={},n=0,P=window.parent;
if(!live)window.__ACORA_DATA__=rows;
function cp(x){return JSON.parse(JSON.stringify(x))}
function ro(){return Promise.reject(new Error(C?'읽기 전용 화면: 앱의 아티팩트 보기에서만 저장됨':'저장한 아티팩트에서만 데이터를 쓸 수 있음'))}
function ask(m){return new Promise(function(ok,no){var k=++n;wait[k]={ok:ok,no:no};m.acoraData=1;m.req=k;P.postMessage(m,'*');setTimeout(function(){if(wait[k]){delete wait[k];no(new Error('응답 없음'))}},15000)})}
window.addEventListener('message',function(e){if(!live||e.source!==P)return;var d=e.data;if(!d||d.acoraData!==1)return;
if(d.res&&wait[d.res]){var w=wait[d.res];delete wait[d.res];if(d.error)w.no(new Error(d.error));else w.ok(d.value)}
else if(d.change&&Array.isArray(d.rows)){rows=d.rows;subs.forEach(function(f){try{f(cp(rows))}catch(x){}})}});
A.data={
get:function(){return live?ask({op:'get'}):Promise.resolve(cp(rows))},
add:function(row){return live?ask({op:'add',row:row}):ro()},
update:function(id,patch){return live?ask({op:'update',id:id,row:patch}):ro()},
remove:function(id){return live?ask({op:'remove',id:id}):ro()},
onChange:function(fn){if(typeof fn==='function')subs.push(fn)}
};})();</script>`;
}

// 문서 head 맨 앞(없으면 html·doctype 뒤, 그것도 없으면 맨 앞)에 끼움. 블록 도우미 주입(server/blocks.mjs injectHead)과 같은 자리
export function withData(html, cfg) {
  const s = dataScript(cfg);
  const m = html.match(/<head(\s[^>]*)?>/i) || html.match(/<html(\s[^>]*)?>/i) || html.match(/^\s*<!doctype[^>]*>/i);
  return m ? html.slice(0, m.index + m[0].length) + s + html.slice(m.index + m[0].length) : s + html;
}
