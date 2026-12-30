// SVG paths for 45-degree cut corners. `inset` keeps a stroke inside the view, so it isn't clipped.
export type Corner = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';

export const ALL_CORNERS: readonly Corner[] = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

export function chamferPath(width: number, height: number, cut: number, corners: readonly Corner[], inset = 0): string {
  const left = inset;
  const top = inset;
  const right = width - inset;
  const bottom = height - inset;
  const most = Math.max(0, Math.min(cut, (right - left) / 2, (bottom - top) / 2));
  const at = (corner: Corner) => (corners.includes(corner) ? most : 0);
  const tl = at('topLeft');
  const tr = at('topRight');
  const br = at('bottomRight');
  const bl = at('bottomLeft');
  return [
    `M${left + tl} ${top}`,
    `H${right - tr}`,
    `L${right} ${top + tr}`,
    `V${bottom - br}`,
    `L${right - br} ${bottom}`,
    `H${left + bl}`,
    `L${left} ${bottom - bl}`,
    `V${top + tl}`,
    'Z',
  ].join(' ');
}

// One bracket per corner. It follows the cut where there is one, and is a plain right angle elsewhere.
export function bracketPath(width: number, height: number, arm: number, cut: number, corners: readonly Corner[], inset = 0): string {
  const l = inset;
  const t = inset;
  const r = width - inset;
  const b = height - inset;
  const c = (corner: Corner) => (corners.includes(corner) ? cut : 0);
  const tl = c('topLeft');
  const tr = c('topRight');
  const br = c('bottomRight');
  const bl = c('bottomLeft');
  return [
    `M${l} ${t + tl + arm} V${t + tl} L${l + tl} ${t} H${l + tl + arm}`,
    `M${r - tr - arm} ${t} H${r - tr} L${r} ${t + tr} V${t + tr + arm}`,
    `M${r} ${b - br - arm} V${b - br} L${r - br} ${b} H${r - br - arm}`,
    `M${l + bl + arm} ${b} H${l + bl} L${l} ${b - bl} V${b - bl - arm}`,
  ].join(' ');
}
