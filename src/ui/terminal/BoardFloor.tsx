import { memo, useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { boardTiles } from '../../utils/boardTiles';
import { boardLayout, HAND_SPACE } from '../../utils/screenSize';
import { ALL_CORNERS, chamferPath } from './geometry';
import { palette } from './tokens';

export const TILE_CUT = 7;
export const THICK = 3.5; // the side of a tile you can see under its front edge
export const DROP = 9; // how far below the tile its shadow lands on the grid
export const SOFT = [9, 6, 3]; // the shadow's soft rim, from the outside in

/** What makes the zones float, on a phone without Skia: each tile's shadow on the grid, and its lit front edge. */
function BoardFloorView() {
  const { width, height } = useWindowDimensions();
  const { shadows, sides, tops } = useMemo(() => {
    const { zone, opponentBottom } = boardLayout();
    const tiles = boardTiles({ width, height, zone, opponentBottom, myBottom: height - HAND_SPACE });
    const at = (dy: number) => tiles.map((t) => ({ key: `${t.x}-${t.y}`, x: t.x, y: t.y + dy, d: chamferPath(t.width, t.height, TILE_CUT, ALL_CORNERS) }));
    return { shadows: at(DROP), sides: at(THICK), tops: at(0) };
  }, [width, height]);
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={width} height={height}>
      {shadows.map((t) => (
        <G key={t.key} x={t.x} y={t.y}>
          {SOFT.map((rim) => <Path key={rim} d={t.d} fill="none" stroke={palette.baseDeep} strokeOpacity={0.13} strokeWidth={rim} strokeLinejoin="round" />)}
          <Path d={t.d} fill={palette.baseDeep} fillOpacity={0.42} />
        </G>
      ))}
      {sides.map((t) => (
        <G key={t.key} x={t.x} y={t.y}>
          <Path d={t.d} fill={palette.tileSide} stroke={palette.tileSide} strokeWidth={1} />
        </G>
      ))}
      {tops.map((t) => (
        <G key={t.key} x={t.x} y={t.y}>
          <Path d={t.d} fill={palette.tile} />
        </G>
      ))}
    </Svg>
  );
}

export const BoardFloor = memo(BoardFloorView);
