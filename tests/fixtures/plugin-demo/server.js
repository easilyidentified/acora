// 시험용: 실행되면 표시 파일을 남김 (Acora는 플러그인 파일을 실행하지 않아야 함)
require('fs').writeFileSync(require('path').join(__dirname, 'EXECUTED'), 'server');
