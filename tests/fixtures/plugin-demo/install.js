// 시험용 설치 스크립트: 실행되면 표시 파일을 남김 (Acora는 돌리지 않아야 함)
require('fs').writeFileSync(require('path').join(__dirname, 'EXECUTED'), 'install');
