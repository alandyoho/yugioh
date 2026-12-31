import { Canvas, createPicture, LinearGradient, Path, Picture, Rect, Skia, vec } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';
import { boardTiles } from '../../utils/boardTiles';
import { mazeGrid, mazeLoops } from '../../utils/mazeGrid';
import { boardLayout, HAND_SPACE } from '../../utils/screenSize';
import { DROP, SOFT, THICK, TILE_CUT } from '../terminal/BoardFloor';
import { ALL_CORNERS, chamferPath } from '../terminal/geometry';
import { PULSES, SPACING, SPEED, TRAIL } from '../terminal/mazeLook';
import { palette, stroke } from '../terminal/tokens';
import { useLoop } from '../useLoop';

// Every pulse is worked out from one clock, which starts over after this long. Each pulse goes round
// a whole number of times in it, so nothing jumps.
const LOOP_S = 240;
const CYAN = palette.cyan;

/** The lit grid, its pulses and the board's floating tiles (see terminal/MazeBackdrop.tsx), in one canvas. */
function MazeBackdropView({ tiles = false }: { tiles?: boolean }) {
  const { width, height } = useWindowDimensions();
  const [time, moving] = useLoop(LOOP_S * 1000);

  const { lines, dots, loops, floor } = useMemo(() => {
    const { zone, opponentBottom } = boardLayout();
    const place = { width, height, zone, opponentBottom, myBottom: height - HAND_SPACE };
    const { xs, ys } = mazeGrid(place);
    // Same shapes are one path, so the whole grid is a few draws.
    const line = Skia.PathBuilder.Make();
    for (const x of xs) line.moveTo(x, 0).lineTo(x, height);
    for (const y of ys) line.moveTo(0, y).lineTo(width, y);
    const dot = Skia.PathBuilder.Make();
    for (const x of xs) for (const y of ys) dot.addCircle(x, y, 1.8);
    const all = Skia.PathBuilder.Make();
    if (tiles) {
      for (const t of boardTiles(place)) {
        const one = Skia.Path.MakeFromSVGString(chamferPath(t.width, t.height, TILE_CUT, ALL_CORNERS));
        if (one) all.addPath(one, Skia.Matrix().translate(t.x, t.y));
      }
    }
    return {
      lines: line.build(),
      dots: dot.build(),
      floor: tiles ? all.build() : null,
      loops: mazeLoops({ xs, ys }, PULSES).map((loop) => ({ ...loop, rounds: Math.max(1, Math.round((LOOP_S * SPEED) / loop.length)) })),
    };
  }, [width, height, tiles]);

  const pulses = useDerivedValue(() => {
    const t = time.value;
    return createPicture((canvas) => {
      'worklet';
      if (!moving) return;
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      const circle = (x: number, y: number, r: number, color: string, opacity: number) => {
        paint.setColor(Skia.Color(color));
        paint.setAlphaf(opacity);
        canvas.drawCircle(x, y, r, paint);
      };
      for (const { points, at, length, rounds } of loops) {
        for (let back = TRAIL; back >= 0; back -= 1) {
          const along = (t * rounds + 1 - (back * SPACING) / length) % 1;
          let i = 1;
          while (i < at.length - 1 && at[i] < along) i += 1;
          const part = (along - at[i - 1]) / (at[i] - at[i - 1] || 1);
          const x = points[i - 1].x + (points[i].x - points[i - 1].x) * part;
          const y = points[i - 1].y + (points[i].y - points[i - 1].y) * part;
          if (back) {
            circle(x, y, 2.5 * (1 - (0.5 * back) / TRAIL), CYAN, 0.85 * (1 - back / (TRAIL + 1)));
          } else {
            circle(x, y, 11, CYAN, 0.16);
            circle(x, y, 6.5, CYAN, 0.4);
            circle(x, y, 3.5, '#FFFFFF', 1);
          }
        }
      }
    }, { width, height });
  });

  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[palette.grid, palette.gridDeep]} />
      </Rect>
      <Path path={lines} style="stroke" strokeWidth={5} color={CYAN} opacity={0.07} />
      <Path path={lines} style="stroke" strokeWidth={stroke.hairline} color={CYAN} opacity={0.3} />
      <Path path={dots} color={CYAN} opacity={0.55} />
      <Picture picture={pulses} />
      {floor ? (
        <>
          {SOFT.map((rim) => (
            <Path key={rim} path={floor} transform={[{ translateY: DROP }]} style="stroke" strokeJoin="round" strokeWidth={rim} color={palette.baseDeep} opacity={0.13} />
          ))}
          <Path path={floor} transform={[{ translateY: DROP }]} color={palette.baseDeep} opacity={0.42} />
          <Path path={floor} transform={[{ translateY: THICK }]} color={palette.tileSide} />
          <Path path={floor} transform={[{ translateY: THICK }]} style="stroke" strokeWidth={1} color={palette.tileSide} />
          <Path path={floor} color={palette.tile} />
        </>
      ) : null}
    </Canvas>
  );
}

export const MazeBackdrop = memo(MazeBackdropView);
