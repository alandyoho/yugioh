import React from 'react';
import { Image, View } from 'react-native';
import defaultAvatarImage from '../../assets/default-image.jpg';
import { colors } from '../ui/theme';
import RankRing, { RANK_LOOKS } from './RankRing';

/**
 * A player's round picture, with their rank's ring around it (server/shared/ranks.js). The ring
 * reaches about a fifth of `size` past the picture on every side, over whatever is there: it takes no space.
 * `moving` lets the higher ranks shine; leave it off in lists. `edge` outlines a picture without a rank.
 */
export default function Avatar({ imageURL, rank, size, moving, edge, onLoad, style }) {
  const ranked = !!RANK_LOOKS[rank];
  return (
    <View style={[{ width: size, height: size }, style]}>
      <Image source={imageURL ? { uri: imageURL } : defaultAvatarImage} onLoad={onLoad} accessible={false}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt, ...(edge && !ranked ? { borderWidth: 2, borderColor: colors.accent } : null) }} />
      {ranked && <RankRing rank={rank} size={size} moving={moving} />}
    </View>
  );
}
