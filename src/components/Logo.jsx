// 주인 로고 (12-14, 시안 components/Logo.jsx): 말 + 필기체 acora. 밝은 테마 = 검은 그림, 어두운 테마 = 흰 그림. 높이는 className으로
import ink from '@/assets/brand/logo-ink.png';
import white from '@/assets/brand/logo-white.png';
import { cn } from 'cn';

export function Logo({ alt = 'Acora', className }) {
  return (
    <>
      <img src={ink} alt={alt} className={cn('inline w-auto dark:hidden', className)} />
      <img src={white} alt={alt} className={cn('hidden w-auto dark:inline', className)} />
    </>
  );
}
