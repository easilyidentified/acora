// 화살표 길 하나 (편집기 PlanEdge · 읽기 전용 WorkflowMini 공용)
// - 앞으로 가는 화살표 = 부드러운 곡선
// - 되돌아가는 화살표(대상이 왼쪽) = 출구에서 오른쪽으로 나가 지나는 노드들 아래로 돌아 대상 왼쪽으로 들어감 (노드를 가로지르지 않음)
// - bend {dx, dy} = 사용자가 끌어 옮긴 꺾는 점 (기본 자리에서 얼마나). 반환 {d, x, y} = 길 · 꺾는 점(손잡이·글 자리)
export const GAP = 28; // 노드에서 띄우는 거리
const R = 14; // 모서리 둥글기
const f = (v) => Math.round(v * 10) / 10;

// 꺾인 선을 둥근 모서리로
function rounded(pts) {
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i - 1], c = pts[i], n = pts[i + 1];
    const l1 = Math.hypot(c.x - p.x, c.y - p.y), l2 = Math.hypot(n.x - c.x, n.y - c.y), k = Math.min(R, l1 / 2, l2 / 2);
    if (!(k > 0)) { d += ` L${f(c.x)},${f(c.y)}`; continue; }
    d += ` L${f(c.x + ((p.x - c.x) * k) / l1)},${f(c.y + ((p.y - c.y) * k) / l1)} Q${f(c.x)},${f(c.y)} ${f(c.x + ((n.x - c.x) * k) / l2)},${f(c.y + ((n.y - c.y) * k) / l2)}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${f(z.x)},${f(z.y)}`;
}

// boxes = [{x, y, w, h}] 노드 상자 (같은 좌표)
export function edgeRoute({ sx, sy, tx, ty, boxes = [], bend = null }) {
  const bx = +bend?.dx || 0, by = +bend?.dy || 0;
  if (tx >= sx) { // 앞으로 (가까이 붙은 노드도 곡선)
    const x = (sx + tx) / 2 + bx, y = (sy + ty) / 2 + by;
    if (!bx && !by) { const k = Math.max(Math.min(40, Math.abs(ty - sy) / 2), (tx - sx) / 2); return { d: `M${f(sx)},${f(sy)} C${f(sx + k)},${f(sy)} ${f(tx - k)},${f(ty)} ${f(tx)},${f(ty)}`, x, y }; }
    // 꺾는 점을 지나는 곡선 두 개 (양 끝은 가로로 나가고 들어옴, 꺾는 점에서는 시작→끝 방향)
    const L = Math.hypot(tx - sx, ty - sy) || 1, ux = (tx - sx) / L, uy = (ty - sy) / L;
    const k1 = Math.max(30, Math.hypot(x - sx, y - sy) / 2), k2 = Math.max(30, Math.hypot(tx - x, ty - y) / 2);
    return { d: `M${f(sx)},${f(sy)} C${f(sx + k1)},${f(sy)} ${f(x - ux * k1 * 0.6)},${f(y - uy * k1 * 0.6)} ${f(x)},${f(y)} C${f(x + ux * k2 * 0.6)},${f(y + uy * k2 * 0.6)} ${f(tx - k2)},${f(ty)} ${f(tx)},${f(ty)}`, x, y };
  }
  // 되돌아감: 가로 구간(x0~x1)에 걸친 노드를 피해 아래로 내려가며 빈 줄을 찾음
  let x1 = sx + GAP, x0 = tx - GAP, yb = sy;
  const hit = (b) => b.x < x1 && b.x + b.w > x0 && yb > b.y - GAP && yb < b.y + b.h + GAP;
  for (let i = 0; i < 60; i++) { const b = boxes.find(hit); if (!b) break; yb = b.y + b.h + GAP; }
  yb += by;
  const x = (x0 + x1) / 2 + bx;
  x1 = Math.max(x1, x + GAP); x0 = Math.min(x0, x - GAP);
  return { d: rounded([{ x: sx, y: sy }, { x: x1, y: sy }, { x: x1, y: yb }, { x: x0, y: yb }, { x: x0, y: ty }, { x: tx, y: ty }]), x, y: yb, back: true };
}
