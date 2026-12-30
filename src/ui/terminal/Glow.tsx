import { memo, useId } from 'react';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

// A soft inner glow: three lines on the border, each wider and fainter, clipped to the
// shape so nothing spills past the cut corners. It costs three vector strokes, where a blur would need an extra
// off-screen pass on every frame.
const LAYERS = [
  { width: 4, opacity: 0.28 },
  { width: 9, opacity: 0.13 },
  { width: 16, opacity: 0.07 },
] as const;

function GlowView({ d, color, width, height, fillOpacity = 0 }: { d: string; color: string; width: number; height: number; fillOpacity?: number }) {
  const clip = `glow-${useId().replace(/\W/g, '')}`;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <ClipPath id={clip}>
          <Path d={d} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clip})`}>
        {LAYERS.map((layer, i) => (
          <Path key={layer.width} d={d} fill={i === 0 && fillOpacity ? color : 'none'} fillOpacity={fillOpacity} stroke={color} strokeOpacity={layer.opacity} strokeWidth={layer.width} />
        ))}
      </G>
    </Svg>
  );
}

export const Glow = memo(GlowView);
