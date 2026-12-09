// 앱 규격 v0 (docs/specs/app-spec-v0.md) 4·5절: 권한 이름과 SDK 함수 → 필요한 권한. 서버(server/apps.mjs)와 호스트(src/apps/host.js)가 같은 표를 씀
import { t } from './i18n/index.mjs';
export const APP_PERMS = ['agent.talk', 'agent.list', 'notify', 'net', 'data.read', 'file.pick', 'workflow.run'];
// null = 기본 (설치만으로). 표에 없는 함수는 없음 (METHOD_NOT_FOUND)
export const APP_METHODS = {
  'app.info': null, 'ui.theme': null, 'ui.toast': null,
  'storage.get': null, 'storage.set': null, 'storage.list': null, 'storage.remove': null,
  'agent.list': 'agent.list',
  'conv.create': 'agent.talk', 'conv.send': 'agent.talk', 'conv.list': 'agent.talk', 'conv.messages': 'agent.talk', 'conv.stop': 'agent.talk', 'conv.rename': 'agent.talk',
  notify: 'notify',
  'pick.item': 'data.read', 'pick.file': 'file.pick', 'workflow.run': 'workflow.run', // 표에만 (서버는 동의 확인 뒤 501, 구현은 다음 단계)
};
// 민감 권한 (5절): 활동 기록에 사용을 남김. 그중 PROMPT_PERMS는 외부 앱이 처음 쓸 때 호스트가 앱 위에 묻는 창 [이번만]·[항상 허락]·[거절]
// agent.talk는 설치 때 agent 고르기로 정해서 쓸 때마다 묻지 않음
export const SENSITIVE_PERMS = ['agent.talk', 'data.read', 'file.pick', 'workflow.run'];
export const PROMPT_PERMS = ['data.read', 'file.pick', 'workflow.run'];
export const needsPrompt = (app, method) => { const p = APP_METHODS[method]; return !!p && app?.source !== 'official' && PROMPT_PERMS.includes(p) && !(app?.always || []).includes(p); };
// 권한 이름 → 사람이 읽는 짧은 이름 (App 관리·동의 창)
const PERM_KEY = { 'agent.talk': 'appPerm.agentTalk', 'agent.list': 'appPerm.agentList', notify: 'appPerm.notify', net: 'appPerm.net', 'data.read': 'appPerm.dataRead', 'file.pick': 'appPerm.filePick', 'workflow.run': 'appPerm.workflowRun' };
export const PERM_LABEL = Object.defineProperties({}, Object.fromEntries(Object.entries(PERM_KEY).map(([p, k]) => [p, { enumerable: true, get: () => t(k) }]))); // 읽을 때 지금 언어 (v15 4-1)
// 호스트가 직접 처리하는 함수 (서버로 안 감)
export const HOST_METHODS = ['ui.theme', 'ui.toast'];
export const methodAllowed = (method, granted = []) => Object.hasOwn(APP_METHODS, method) && (APP_METHODS[method] === null || granted.includes(APP_METHODS[method]));
