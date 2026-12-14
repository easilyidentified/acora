import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

// 설명은 툴팁만 (CLAUDE.md 화면 규칙). children = 요소 하나 (그 요소가 툴팁을 띄움)
// 공급자를 안에 둠: 따로 그리는 뿌리(대화 위젯 등)에서도 그대로 씀
export function Tip({ label, side = 'top', children }) {
  if (!label) return children;
  return (
    <TooltipProvider delayDuration={400}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side={side} sideOffset={6}>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
