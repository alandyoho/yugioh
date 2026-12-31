import React, { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { useLoop } from '../ui/useLoop';

// The ring a rank (server/shared/ranks.js) puts around a player's picture. Each metal has a bit
// more to it than the one before: iron is a riveted band, diamond is cut stone, lit from behind.
//
// Drawn on a 100 × 100 square with the picture in the middle, PHOTO across, so it reaches outside
// the picture's own space. Everything still is one drawing; what moves is a turned or faded layer.
export const PHOTO = 72;
const C = 50, R = PHOTO / 2;

// metal: the band's shades, from the top left. text: for the rank's name on the dark background.
export const RANK_LOOKS = {
  iron: { text: '#A8A4A1', metal: ['#8D8A88', '#4A4745', '#6F6B69', '#2F2D2C'], band: 4.5 },
  copper: { text: '#F0A070', metal: ['#FFC29A', '#A8562A', '#E58B58', '#6E3315'], band: 5 },
  silver: { text: '#DDE3EC', metal: ['#FFFFFF', '#8D97A6', '#E4E9F0', '#6C7685'], band: 5.5 },
  gold: { text: '#FFD24A', metal: ['#FFF3B0', '#D99A12', '#FFD95A', '#8F5B06'], band: 6, glow: '#FFB400', turn: 6000 },
  platinum: { text: '#BFE3F5', metal: ['#FFFFFF', '#86B4CC', '#E9F8FF', '#5A8BA8'], band: 6, glow: '#8FDCFF', turn: 5000 },
  diamond: { text: '#9BF3FF', metal: ['#FFFFFF', '#7FE9FF', '#C9B8FF', '#4FB4F0'], band: 7, glow: '#6FE8FF', turn: 4500 },
};

const at = (deg, r) => { const a = ((deg - 90) * Math.PI) / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
const points = (...list) => list.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
const around = (n, draw, from = 0) => Array.from({ length: n }, (_, i) => draw(from + (360 / n) * i, i));
const arc = (from, to, r) => { const [x, y] = at(from, r), [u, v] = at(to, r); return `M${x} ${y}A${r} ${r} 0 0 1 ${u} ${v}`; };
// A point standing on the ring: `wide` degrees at its foot.
const spike = (deg, foot, tip, wide) => points(at(deg - wide / 2, foot), at(deg, tip), at(deg + wide / 2, foot));

// Laurel leaves up both sides, from the bottom.
const LEAVES = [200, 217, 234, 251, 268].flatMap((deg) => [[deg, 1], [360 - deg, -1]]);
const leaf = (deg, way) => {
  const [x, y] = at(deg, 42), [u, v] = at(deg + 17 * way, 48.5), [p, q] = at(deg + 13 * way, 42.5), [s, t] = at(deg + 3 * way, 48.5);
  return `M${x} ${y}Q${s} ${t} ${u} ${v}Q${p} ${q} ${x} ${y}Z`;
};
// Diamond's band: cut facets, each a different shade.
const CUTS = 20, SHADES = ['#FFFFFF', '#8BEBFF', '#D9CCFF', '#4FBDF2', '#E8FCFF', '#A79BFF', '#6FE0FF', '#FFD9F5'];
const facets = around(CUTS, (deg, i) => {
  const step = 360 / CUTS, a = at(deg, R), b = at(deg + step, R), top = at(deg + step / 2, R + 8.5), last = at(deg - step / 2, R + 8.5);
  return [[points(a, b, top), SHADES[(i * 3) % 8]], [points(last, a, top), SHADES[(i * 5 + 2) % 8]]];
}).flat();
const SPARKS = [[28, 47, 5, 0], [112, 46, 3.5, 0.35], [160, 48, 4.5, 0.7], [236, 46, 4, 0.2], [318, 47, 3.5, 0.55]];
const spark = (deg, r, size) => {
  const [x, y] = at(deg, r), s = size, w = size * 0.2;
  return `M${x} ${y - s}L${x + w} ${y - w}L${x + s} ${y}L${x + w} ${y + w}L${x} ${y + s}L${x - w} ${y + w}L${x - s} ${y}L${x - w} ${y - w}Z`;
};

// What each rank has beyond its band, drawn behind it and in front of it.
const BEHIND = {
  silver: () => around(4, (deg) => <Polygon key={deg} points={spike(deg, 41, 48, 13)} fill="#C5CDD8" stroke="#6C7685" strokeWidth={0.6} />, 45),
  gold: () => LEAVES.map(([deg, way]) => <Path key={deg} d={leaf(deg, way)} fill="#F2B824" stroke="#8F5B06" strokeWidth={0.5} />),
  platinum: () => around(16, (deg, i) => <Polygon key={deg} points={spike(deg, 41, i % 2 ? 46 : 50, 11)} fill={i % 2 ? '#86B4CC' : '#E9F8FF'} stroke="#5A8BA8" strokeWidth={0.5} />),
  diamond: () => around(12, (deg, i) => <Polygon key={deg} points={spike(deg, 42, i % 2 ? 47 : 49.5, 14)} fill={i % 2 ? '#A79BFF' : '#6FE0FF'} fillOpacity={0.75} />),
};
const FRONT = {
  iron: () => around(8, (deg) => { const [x, y] = at(deg, R + 2); return <Circle key={deg} cx={x} cy={y} r={1.9} fill="#C9C4C0" stroke="#262423" strokeWidth={0.5} />; }, 22.5),
  copper: () => around(4, (deg) => <Path key={deg} d={arc(deg - 9, deg + 9, R + 2.5)} stroke="#FFD2B3" strokeWidth={7} fill="none" />, 45),
  gold: () => <Path d="M42 11.5 40.5 3l5 3.5L50 1l4.5 5.5 5-3.5L58 11.5z" fill="#FFE27A" stroke="#8F5B06" strokeWidth={0.8} strokeLinejoin="round" />,
  platinum: () => <Polygon points={points([50, 2], [55, 9], [50, 16], [45, 9])} fill="#D8F4FF" stroke="#3E7A99" strokeWidth={0.8} />,
  diamond: () => (
    <G stroke="#2B7FB8" strokeWidth={0.5} strokeLinejoin="round">
      <Polygon points="42,5 45.5,1 54.5,1 58,5 50,16" fill="#BDF6FF" />
      <Polygon points="42,5 47,5 50,16" fill="#6FE0FF" />
      <Polygon points="53,5 58,5 50,16" fill="#A79BFF" />
      <Polygon points="47,5 50,1 53,5" fill="#FFFFFF" />
    </G>
  ),
};

function Turning({ time, back, children }) {
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${time.value * (back ? -360 : 360)}deg` }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

function Spark({ time, size, place: [deg, r, big, late] }) {
  const style = useAnimatedStyle(() => {
    const t = (time.value + late) % 1;
    return { opacity: t < 0.4 ? Math.sin((t / 0.4) * Math.PI) : 0 };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={size} height={size} viewBox="0 0 100 100"><Path d={spark(deg, r, big)} fill="#FFFFFF" /></Svg>
    </Animated.View>
  );
}

// Light running round the band; for diamond, colours turning behind it and sparkles too.
function Moving({ rank, size }) {
  const { band, turn, glow } = RANK_LOOKS[rank];
  const [time, moving] = useLoop(turn);
  if (!moving) return null;
  const r = R + band / 2;
  return (
    <>
      <Turning time={time}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <G fill="none" strokeLinecap="round" stroke="#FFFFFF">
            <Path d={arc(-34, 34, r)} strokeWidth={band * 0.7} strokeOpacity={0.22} />
            <Path d={arc(-18, 18, r)} strokeWidth={band * 0.6} strokeOpacity={0.45} />
            <Path d={arc(-6, 6, r)} strokeWidth={band * 0.5} strokeOpacity={0.9} />
          </G>
        </Svg>
      </Turning>
      {rank !== 'gold' && (
        <Turning time={time} back>
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <G fill="none" strokeLinecap="round" strokeWidth={1.4}>
              <Path d={arc(20, 95, 47.5)} stroke={glow} strokeOpacity={0.8} />
              <Path d={arc(200, 275, 47.5)} stroke={rank === 'diamond' ? '#FF9BEA' : '#FFFFFF'} strokeOpacity={0.8} />
            </G>
          </Svg>
        </Turning>
      )}
      {rank === 'diamond' && SPARKS.map((place) => <Spark key={place[0]} time={time} size={size} place={place} />)}
    </>
  );
}

/** `size` is the picture's; the ring is drawn around it. `moving`: gold and up shine. */
function RankRing({ rank, size: photo, moving = false }) {
  const id = `r${useId().replace(/[^A-Za-z0-9]/g, '')}`; // each drawing needs its own
  const look = RANK_LOOKS[rank];
  if (!look) return null;
  const size = (photo * 100) / PHOTO, out = (photo - size) / 2;
  const { metal, band, glow } = look;
  const [behind, front] = [BEHIND[rank], FRONT[rank]];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: out, top: out, width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
        <Defs>
          <LinearGradient id={`${id}m`} x1="0.1" y1="0" x2="0.9" y2="1">
            {metal.map((color, i) => <Stop key={color} offset={i / 3} stopColor={color} />)}
          </LinearGradient>
          {glow && (
            <RadialGradient id={`${id}g`} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
              <Stop offset="0.76" stopColor={glow} stopOpacity={0.75} />
              <Stop offset="1" stopColor={glow} stopOpacity={0} />
            </RadialGradient>
          )}
        </Defs>
        {glow && <Circle cx={C} cy={C} r={43.5} fill="none" stroke={`url(#${id}g)`} strokeWidth={13} />}
        {behind && behind()}
        {rank === 'diamond'
          ? facets.map(([shape, color], i) => <Polygon key={i} points={shape} fill={color} stroke="#3C9BD6" strokeWidth={0.3} />)
          : <Circle cx={C} cy={C} r={R + band / 2} fill="none" stroke={`url(#${id}m)`} strokeWidth={band} />}
        <Circle cx={C} cy={C} r={R + 0.3} fill="none" stroke="#040814" strokeOpacity={0.55} strokeWidth={0.9} />
        {rank !== 'diamond' && <Circle cx={C} cy={C} r={R + band} fill="none" stroke="#040814" strokeOpacity={0.4} strokeWidth={0.7} />}
      </Svg>
      {moving && look.turn && <Moving rank={rank} size={size} />}
      {front && <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>{front()}</Svg>}
    </View>
  );
}

export default memo(RankRing);
