// A cover-flow style card carousel: the centered card faces you, its neighbours are turned,
// shrunk and fanned out to the sides. Swipe to scroll; it snaps to a card when you let go.
// Tap the centered card to call onPress(index); tap a side card to bring it to the center.
// Hold the centered card still to call onLongPress(index).
// Stands in for react-native-coverflow (unmaintained since 2018), with the same look and
// the same options. Only the cards near the center are drawn, so long result lists stay quick.
import React, { Component } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const VISIBLE_EACH_SIDE = 4;
const HOLD_MS = 450; // how long a still finger on the centered card counts as holding it

export default class CardCarousel extends Component {
  static defaultProps = {
    initialSelection: 0,
    spacing: 100,        // how far the first card on each side sits from the center
    wingSpan: 80,        // extra distance for the second card on each side
    rotation: 50,        // how far side cards are turned, in degrees
    midRotation: 50,     // how far a card is turned halfway to the side
    scaleDown: 0.8,      // size of the first card on each side
    scaleFurther: 0.75,  // size of the second card on each side
    perspective: 800,
    sensitivity: 60,     // finger travel, in points, that scrolls one card
    deceleration: 0.994, // how quickly a flick slows down
  };

  constructor(props) {
    super(props);
    const start = clamp(props.initialSelection, 0, Math.max(0, this.count(props) - 1));
    this.scroll = new Animated.Value(start);
    this.position = start;
    this.state = { selection: start, width: 0, cardWidth: 0 };
    this.scroll.addListener(({ value }) => {
      this.position = value;
      const selection = clamp(Math.round(value), 0, Math.max(0, this.count() - 1));
      if (selection !== this.state.selection) {
        this.setState({ selection });
        if (this.props.onChange) this.props.onChange(selection);
      }
    });
  }

  count = (props = this.props) => React.Children.count(props.children);

  componentDidUpdate(prevProps) {
    // New search results: keep the selection inside the list.
    if (this.count(prevProps) !== this.count()) {
      const last = Math.max(0, this.count() - 1);
      if (this.position > last || this.position < 0) {
        this.scroll.stopAnimation();
        this.scroll.setValue(clamp(Math.round(this.position), 0, last));
      }
    }
  }

  componentWillUnmount() {
    clearTimeout(this.holdTimer);
    this.scroll.stopAnimation();
    this.scroll.removeAllListeners();
  }

  snapTo = (index = this.position) => {
    const target = clamp(Math.round(index), 0, Math.max(0, this.count() - 1));
    Animated.spring(this.scroll, { toValue: target, useNativeDriver: false }).start();
  };

  // A tap: on the centered card, report it; on a side card, bring that card to the center.
  handleTap = (x) => {
    const offset = x - this.state.width / 2;
    const half = (this.state.cardWidth || this.props.spacing) / 2;
    const selection = Math.round(this.position);
    if (Math.abs(offset) <= half) {
      if (this.props.onPress) this.props.onPress(selection);
      return;
    }
    const steps = Math.abs(offset) <= half + this.props.spacing ? 1 : 2;
    this.snapTo(selection + Math.sign(offset) * steps);
  };

  pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (evt, gesture) => Math.abs(gesture.dx) > 10,
    onPanResponderTerminationRequest: () => true,
    onPanResponderGrant: (evt) => {
      this.scroll.stopAnimation();
      this.scroll.extractOffset();
      // Holding still on the centered card: onLongPress (to read it), and no tap on release.
      this.held = false;
      clearTimeout(this.holdTimer);
      const x = evt.nativeEvent.locationX;
      if (this.props.onLongPress) {
        this.holdTimer = setTimeout(() => {
          const half = (this.state.cardWidth || this.props.spacing) / 2;
          const offset = (x ?? this.state.width / 2) - this.state.width / 2;
          if (Math.abs(offset) > half) return;
          this.held = true;
          this.props.onLongPress(Math.round(this.position));
        }, HOLD_MS);
      }
    },
    onPanResponderMove: (evt, gesture) => {
      if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8) clearTimeout(this.holdTimer);
      this.scroll.setValue(-gesture.dx / this.props.sensitivity);
    },
    onPanResponderRelease: (evt, gesture) => {
      clearTimeout(this.holdTimer);
      this.scroll.flattenOffset();
      if (this.held) { this.held = false; this.snapTo(); return; }
      if (Math.abs(gesture.dx) < 6 && Math.abs(gesture.dy) < 6) {
        this.handleTap(evt.nativeEvent.locationX ?? gesture.x0 - (this.pageX || 0));
        return;
      }
      const last = this.count() - 1;
      const selection = Math.round(this.position);
      // A flick keeps scrolling, then snaps; otherwise snap straight to the nearest card.
      if (selection > 0 && selection < last - 1 && Math.abs(gesture.vx) > 1) {
        const velocity = -Math.sign(gesture.vx) * (clamp(Math.abs(gesture.vx), 3, 5) / this.props.sensitivity);
        Animated.decay(this.scroll, { velocity, deceleration: this.props.deceleration, useNativeDriver: false })
          .start(({ finished }) => { if (finished) this.snapTo(); });
      } else {
        this.snapTo();
      }
    },
    onPanResponderTerminate: () => {
      clearTimeout(this.holdTimer);
      this.held = false;
      this.scroll.flattenOffset();
      this.snapTo();
    },
  });

  onLayout = (e) => {
    this.setState({ width: e.nativeEvent.layout.width });
    if (this.container && this.container.measureInWindow) {
      this.container.measureInWindow((x) => { this.pageX = x; });
    }
  };

  renderCard(child, index) {
    const { spacing, wingSpan, rotation, midRotation, perspective, scaleDown, scaleFurther } = this.props;
    const p = index;
    const transform = [
      { perspective },
      {
        translateX: this.scroll.interpolate({
          inputRange: [p - 2, p - 1, p, p + 1, p + 2],
          outputRange: [spacing + wingSpan, spacing, 0, -spacing, -spacing - wingSpan],
        }),
      },
      {
        scale: this.scroll.interpolate({
          inputRange: [p - 2, p - 1, p, p + 1, p + 2],
          outputRange: [scaleFurther, scaleDown, 1, scaleDown, scaleFurther],
        }),
      },
      {
        rotateY: this.scroll.interpolate({
          inputRange: [p - 2, p - 1, p - 0.5, p, p + 0.5, p + 1, p + 2],
          outputRange: [`-${rotation}deg`, `-${rotation}deg`, `-${midRotation}deg`, '0deg', `${midRotation}deg`, `${rotation}deg`, `${rotation}deg`],
          extrapolate: 'clamp',
        }),
      },
    ];
    // The centered card in front, then its neighbours, and so on outwards.
    const depth = 1000 - Math.abs(index - this.state.selection);
    return (
      <View key={child.key ?? index} pointerEvents="none" style={[styles.slot, { zIndex: depth, elevation: depth }]}>
        <Animated.View
          style={{ transform }}
          onLayout={index === this.state.selection ? (e) => {
            const cardWidth = e.nativeEvent.layout.width;
            if (cardWidth && cardWidth !== this.state.cardWidth) this.setState({ cardWidth });
          } : undefined}
        >
          {child}
        </Animated.View>
      </View>
    );
  }

  render() {
    const children = React.Children.toArray(this.props.children);
    const { selection, width } = this.state;
    const from = Math.max(0, selection - VISIBLE_EACH_SIDE);
    const to = Math.min(children.length - 1, selection + VISIBLE_EACH_SIDE);
    const cards = [];
    if (width) for (let i = from; i <= to; i++) cards.push(this.renderCard(children[i], i));
    return (
      <View
        ref={(v) => { this.container = v; }}
        style={[styles.container, this.props.style]}
        onLayout={this.onLayout}
        {...this.pan.panHandlers}
      >
        {cards}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: { overflow: 'visible' },
  slot: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
