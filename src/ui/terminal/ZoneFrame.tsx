import { memo, useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { tileStyle } from '../../utils/screenSize';
import { TILE_CUT } from './BoardFloor';
import { ALL_CORNERS, chamferPath } from './geometry';
import { Glow } from './Glow';
import { palette, stroke, text } from './tokens';

export type ZoneFrameProps = {
  // Chosen or highlighted: a bright border and glow.
  active?: boolean;
  // Where the card being dragged can go: a softer glow than the zone under the finger.
  open?: boolean;
  // What the zone is, shown only while it's empty ("GY").
  label?: string;
  // How many cards a pile holds.
  count?: number;
  // A pile's holder has no border of its own, so its tile isn't moved back by that 1 point.
  pile?: boolean;
  // On the opponent's half, which is drawn rotated: the words are turned back to read.
  upsideDown?: boolean;
};

/** A field zone's outline. Only drawn: it never takes touches, so the zone under it still does. */
function ZoneFrameView({ active = false, open = false, label, count, pile = false, upsideDown = false }: ZoneFrameProps) {
  useWindowDimensions(); // redraws when the window changes size, which tileStyle reads
  const { width, height, inset } = tileStyle();
  const lit = active || open;
  // A pile's outline is drawn over its top card, so there it isn't filled in.
  const onTop = pile && (!label || !!count);
  const edge = pile ? 0 : 1; // the clear border around a zone's holder
  const line = lit ? stroke.active : stroke.hairline;
  const path = useMemo(() => chamferPath(width, height, TILE_CUT, ALL_CORNERS, line / 2), [width, height, line]);
  const turned = upsideDown ? styles.turned : undefined;
  return (
    <View pointerEvents="none" style={[styles.frame, { width, height, left: inset - edge, top: inset - edge }]}>
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Path
          d={path}
          fill={lit ? '#0A4A63' : palette.tile}
          fillOpacity={onTop ? (lit ? 0.35 : 0) : 0.94}
          stroke={lit ? palette.cyan : palette.zoneLine}
          strokeOpacity={active ? 1 : 0.75}
          strokeWidth={line}
        />
      </Svg>
      {lit ? (
        <View style={[StyleSheet.absoluteFill, !active && styles.soft]}>
          <Glow d={path} color={palette.cyan} width={width} height={height} />
        </View>
      ) : null}
      {label && !count ? <Text style={[text.telemetry, turned]}>{label}</Text> : null}
      {count ? (
        <View style={[styles.count, upsideDown ? styles.countTurned : styles.countUpright]}>
          <Text style={[text.telemetry, styles.countText, turned]}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
}

export const ZoneFrame = memo(ZoneFrameView);

const styles = StyleSheet.create({
  frame: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  soft: { opacity: 0.6 },
  turned: { transform: [{ rotate: '180deg' }] },
  count: { position: 'absolute', minWidth: 18, paddingHorizontal: 3, paddingVertical: 1, alignItems: 'center', backgroundColor: 'rgba(4, 8, 20, 0.88)' },
  countUpright: { right: 3, bottom: 4 },
  countTurned: { left: 3, top: 4 },
  countText: { color: palette.text },
});
