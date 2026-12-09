// 화면 글 사전을 desktop(CommonJS)에서 쓰기 (v15 4단계). 원본 = shared/i18n (화면·서버와 같은 사전)
// 언어 = 데이터 폴더 settings.json lang (없으면 OS 언어). 서버가 언어를 바꾸면 main.cjs가 setLang 뒤 메뉴를 다시 만듦
// ready: 사전을 다 읽은 뒤 풀림 (main.cjs가 메뉴·창을 만들기 전에 기다림)
const fs = require('fs');
const path = require('path');
let m = null;
try { m = require('../shared/i18n/index.mjs'); } catch { /* 아래 ready 에서 읽음 */ }
const ready = m ? Promise.resolve(m) : import('../shared/i18n/index.mjs').then((x) => { m = x; return x; });
const savedLang = (dataDir) => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')).lang; } catch { return undefined; } };
module.exports = {
  ready,
  t: (key, vars) => (m ? m.t(key, vars) : key),
  loadLang: (dataDir) => ready.then((x) => x.setLang(x.langOf(savedLang(dataDir)))),
  setLang: (l) => m?.setLang(l),
  getLang: () => m?.getLang(),
  texts: (prefixes) => m?.texts(prefixes) || {},
};
