import { createPicture, FilterMode, LinearGradient, MipmapMode, Oval, Picture, processTransform3d, RadialGradient, Rect, Skia, SkImage, useImage, vec } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { PixelRatio, useWindowDimensions } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';
import { driftCards, LOOP_MS, pictureLevel } from '../../utils/driftCards';
import { palette } from '../terminal/tokens';
import { MARGIN, SHADES, Shade, STILL_AT } from '../terminal/driftLook';
import { useLoop } from '../useLoop';
import { Backdrop } from './Backdrop';

const SHARP = require('../../../assets/driftCard.png');
const BLURRED = require('../../../assets/driftCardBlur.png');
const TURN = 2 * Math.PI;
const RAD = Math.PI / 180;
const COPIES = 5;

/** The picture, then copies each half the size of the one before (see pictureLevel). */
function withSmallerCopies(image: SkImage | null): SkImage[] {
  if (!image) return [];
  const copies = [image];
  while (copies.length < COPIES) {
    const from = copies[copies.length - 1];
    const [w, h] = [Math.ceil(from.width() / 2), Math.ceil(from.height() / 2)];
    const surface = Skia.Surface.Make(w, h);
    if (!surface) break;
    surface.getCanvas().drawImageRectOptions(from, Skia.XYWHRect(0, 0, from.width(), from.height()), Skia.XYWHRect(0, 0, w, h), FilterMode.Linear, MipmapMode.None);
    surface.flush();
    copies.push(surface.makeImageSnapshot());
  }
  return copies;
}

const GLOW = {
  colors: [`${palette.electric}57`, `${palette.electric}1F`, `${palette.electric}00`],
  at: [0, 0.4, 1],
};

/** The glass cards drifting upward (see terminal/CardDrift.tsx), all in one canvas. */
function CardDriftView({ shade = 'middle' }: { shade?: Shade }) {
  const { width, height } = useWindowDimensions();
  const [time] = useLoop(LOOP_MS, STILL_AT);
  const sharp = useImage(SHARP);
  const blurred = useImage(BLURRED);
  const sharpCopies = useMemo(() => withSmallerCopies(sharp), [sharp]);
  const blurredCopies = useMemo(() => withSmallerCopies(blurred), [blurred]);
  const density = PixelRatio.get();

  const cards = useMemo(
    () =>
      driftCards({ width, height }).map((card) => {
        const margin = card.blurred ? MARGIN.blurred : MARGIN.sharp;
        return {
          ...card,
          drawn: { width: card.width * margin, height: card.height + card.width * (margin - 1) },
        };
      }),
    [width, height],
  );

  // One picture of every card, drawn again for each frame on the UI thread.
  const picture = useDerivedValue(() => {
    const t = time.value;
    const sway = Math.sin(TURN * t);
    return createPicture((canvas) => {
      'worklet';
      if (!sharpCopies.length || !blurredCopies.length) return;
      const paint = Skia.Paint();
      for (const card of cards) {
        const copies = card.blurred ? blurredCopies : sharpCopies;
        const w = card.drawn.width;
        const h = card.drawn.height;
        const climbed = (t * card.climbs + card.phase) % 1;
        const top = card.from + (card.to - card.from) * climbed;
        if (top > height + h || top < -2 * h) continue;
        const turnX = (card.turnX.start + 360 * card.turnX.turns * t + card.turnX.sway * sway) * RAD;
        const turnY = (card.turnY.start + 360 * card.turnY.turns * t) * RAD;
        const level = pictureLevel({ pixels: copies[0].width(), across: w * density, turnX, turnY, last: copies.length - 1 });
        const nearest = Math.floor(level);
        const blend = level - nearest;
        canvas.save();
        canvas.concat(
          processTransform3d([
            { translateX: card.left + w / 2 },
            { translateY: top + h / 2 },
            { perspective: 500 },
            { rotateX: turnX },
            { rotateY: turnY },
            { rotateZ: (card.turnZ.start + card.turnZ.sway * sway) * RAD },
          ]),
        );
        const place = Skia.XYWHRect(-w / 2, -h / 2, w, h);
        for (let i = nearest; i <= nearest + 1 && i < copies.length; i += 1) {
          const share = i === nearest ? 1 - blend : blend;
          if (share < 0.02) continue;
          const image = copies[i];
          paint.setAlphaf(card.opacity * share);
          canvas.drawImageRectOptions(image, Skia.XYWHRect(0, 0, image.width(), image.height()), place, FilterMode.Linear, MipmapMode.None, paint);
        }
        canvas.restore();
      }
    }, { width, height });
  });

  const all = { x: 0, y: 0, width, height };
  const glow = (cx: number, cy: number, r: number, opacity: number) => (
    <Oval x={cx - r} y={cy - r} width={2 * r} height={2 * r} opacity={opacity}>
      <RadialGradient c={vec(cx, cy)} r={r} colors={GLOW.colors} positions={GLOW.at} />
    </Oval>
  );
  return (
    <Backdrop>
      <Rect {...all}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[palette.base, palette.baseDeep]} />
      </Rect>
      {glow(width / 2, height * 0.16, width * 0.95, 1)}
      {glow(width * 0.25, height * 0.8, width * 0.7, 0.6)}
      <Picture picture={picture} />
      <Rect {...all}>
        <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[...SHADES[shade].colors]} positions={[...SHADES[shade].at]} />
      </Rect>
    </Backdrop>
  );
}

export const CardDrift = memo(CardDriftView);
