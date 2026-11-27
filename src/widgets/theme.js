import { useEffect, useState } from 'react';

// 앱 화면 테마: <html data-theme="light"> | 없음 = 어두움. 바뀌면 다시 그리도록 값을 돌려줌 (아티팩트 iframe·위젯 차트)
const read = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
export function useAppTheme() {
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const ob = new MutationObserver(() => setTheme(read()));
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => ob.disconnect();
  }, []);
  return theme;
}
