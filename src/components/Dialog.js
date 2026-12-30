// Popups: the parts of react-native-popup-dialog this app uses, with the same options and
// look, so every popup keeps its layout. Stands in for that library (unmaintained since 2019),
// which needed patches to work with current React and React Native.
//
//   <Dialog visible onTouchOutside width height dialogStyle containerStyle rounded
//           overlayOpacity overlayBackgroundColor dialogAnimation dialogTitle footer
//           onShow onDismiss onHardwareBackPress>
//   DialogContent, DialogTitle, DialogFooter, DialogButton
//   ScaleAnimation, SlideAnimation ({ slideFrom: 'top' | 'bottom' | 'left' | 'right' }), FadeAnimation
//
// A width or height of 1 or less is a fraction of the screen. Popups draw at the top of the
// app (see Portal.js), above every screen.
import React, { Children, cloneElement, Component } from 'react';
import { Animated, BackHandler, Dimensions, PixelRatio, Platform, StyleSheet, Text, TouchableHighlight, TouchableOpacity, View } from 'react-native';
import { colors, radius, type } from '../ui/theme';
import { DuelWindow } from '../ui/terminal';
import { portal } from './Portal';

const isAndroid = Platform.OS === 'android';
const hairline = 1 / PixelRatio.get();
// A popup that slides up from the bottom of the screen has square bottom corners.
const SHEET_CORNERS = ['topLeft', 'topRight'];
const POSITIONS = { left: 'flex-start', right: 'flex-end', center: 'center' };

// ---- Animations -------------------------------------------------------------------------

class Animation {
  constructor({ initialValue = 0, useNativeDriver = true } = {}) {
    this.animate = new Animated.Value(initialValue);
    this.useNativeDriver = useNativeDriver;
  }
}

export class FadeAnimation extends Animation {
  constructor({ animationDuration = 200, ...options } = {}) {
    super(options);
    this.animationDuration = animationDuration;
  }
  in(onFinished = () => {}) {
    Animated.timing(this.animate, { toValue: 1, duration: this.animationDuration, useNativeDriver: this.useNativeDriver }).start(onFinished);
  }
  out(onFinished = () => {}) {
    Animated.timing(this.animate, { toValue: 0, duration: this.animationDuration, useNativeDriver: this.useNativeDriver }).start(onFinished);
  }
  getAnimations() {
    return { opacity: this.animate };
  }
}

export class ScaleAnimation extends Animation {
  in(onFinished = () => {}) {
    Animated.spring(this.animate, { toValue: 1, velocity: 0, tension: 65, friction: 7, useNativeDriver: this.useNativeDriver }).start(onFinished);
  }
  out(onFinished = () => {}) {
    Animated.timing(this.animate, { toValue: 0, duration: 200, useNativeDriver: this.useNativeDriver }).start(onFinished);
  }
  getAnimations() {
    return { transform: [{ scale: this.animate }] };
  }
}

export class SlideAnimation extends Animation {
  static SLIDE_FROM_TOP = 'top';
  static SLIDE_FROM_BOTTOM = 'bottom';
  static SLIDE_FROM_LEFT = 'left';
  static SLIDE_FROM_RIGHT = 'right';

  constructor({ slideFrom = 'bottom', ...options } = {}) {
    super(options);
    this.slideFrom = slideFrom;
  }
  in(onFinished = () => {}) {
    Animated.spring(this.animate, { toValue: 1, velocity: 0, tension: 65, friction: 10, useNativeDriver: this.useNativeDriver }).start(onFinished);
  }
  out(onFinished = () => {}) {
    Animated.spring(this.animate, { toValue: 0, velocity: 0, tension: 65, friction: 10, useNativeDriver: this.useNativeDriver }).start(onFinished);
  }
  getAnimations() {
    const { width, height } = Dimensions.get('window');
    const from = { top: ['translateY', -height], bottom: ['translateY', height], left: ['translateX', -width], right: ['translateX', width] }[this.slideFrom];
    if (!from) throw new Error(`slideFrom must be 'top', 'bottom', 'left' or 'right', not '${this.slideFrom}'`);
    return { transform: [{ [from[0]]: this.animate.interpolate({ inputRange: [0, 1], outputRange: [from[1], 0] }) }] };
  }
}

// ---- The popup itself -----------------------------------------------------------------------

const CLOSED = 'closed';
const OPENING = 'opening';
const OPENED = 'opened';
const CLOSING = 'closing';

// The dimmed background; tapping it calls onPress.
class Overlay extends Component {
  opacity = new Animated.Value(0);

  componentDidUpdate(prevProps) {
    if (prevProps.visible !== this.props.visible) {
      Animated.timing(this.opacity, {
        toValue: this.props.visible ? this.props.opacity : 0,
        duration: this.props.animationDuration,
        useNativeDriver: this.props.useNativeDriver,
      }).start();
    }
  }

  render() {
    const { onPress, pointerEvents, backgroundColor } = this.props;
    return (
      <Animated.View pointerEvents={pointerEvents} style={[StyleSheet.absoluteFill, { backgroundColor, opacity: this.opacity }]}>
        <TouchableOpacity onPress={onPress} style={StyleSheet.absoluteFill} accessibilityLabel="Close popup" />
      </Animated.View>
    );
  }
}

// Draws one popup and runs its open and close animations.
class Dialog extends Component {
  constructor(props) {
    super(props);
    this.state = {
      dialogAnimation: props.dialogAnimation || new FadeAnimation({ animationDuration: props.animationDuration }),
      dialogState: CLOSED,
    };
  }

  componentDidMount() {
    if (this.props.visible) this.show();
    this.backHandler = BackHandler.addEventListener('hardwareBackPress', () => this.props.onHardwareBackPress());
  }

  componentDidUpdate(prevProps) {
    if (this.props.visible !== prevProps.visible) {
      if (this.props.visible) this.show();
      else this.dismiss();
    }
  }

  componentWillUnmount() {
    if (this.backHandler) this.backHandler.remove();
  }

  show() {
    this.setState({ dialogState: OPENING }, () => {
      this.state.dialogAnimation.in(() => this.setState({ dialogState: OPENED }, this.props.onShow));
    });
  }

  dismiss() {
    this.setState({ dialogState: CLOSING }, () => {
      this.state.dialogAnimation.out(() => this.setState({ dialogState: CLOSED }, this.props.onDismiss));
    });
  }

  get size() {
    const screen = Dimensions.get('window');
    let { width, height } = this.props;
    if (width && width > 0 && width <= 1) width *= screen.width;
    if (height && height > 0 && height <= 1) height *= screen.height;
    return { width, height };
  }

  render() {
    const { dialogState, dialogAnimation } = this.state;
    const {
      rounded, dialogTitle, children, onTouchOutside, hasOverlay, dialogStyle, animationDuration,
      overlayOpacity, useNativeDriver, overlayBackgroundColor, overlayPointerEvents, containerStyle, footer,
    } = this.props;
    // Popups with `rounded` off, or see-through, draw their own frame (the duel screen's do).
    const place = StyleSheet.flatten(dialogStyle) || {};
    const framed = rounded && place.backgroundColor !== 'transparent';
    return (
      <View style={[styles.container, dialogState === CLOSED && styles.hidden, containerStyle]}>
        <Overlay
          pointerEvents={overlayPointerEvents || (dialogState === OPENED ? 'auto' : 'none')}
          visible={hasOverlay && (dialogState === OPENING || dialogState === OPENED)}
          onPress={onTouchOutside}
          backgroundColor={overlayBackgroundColor}
          opacity={overlayOpacity}
          animationDuration={animationDuration}
          useNativeDriver={useNativeDriver}
        />
        <Animated.View style={[styles.dialog, framed ? styles.framed : rounded && styles.round, this.size, dialogStyle, dialogAnimation.getAnimations()]}>
          {framed ? <DuelWindow pointerEvents="none" style={StyleSheet.absoluteFill} corners={place.bottom === 0 ? SHEET_CORNERS : undefined} /> : null}
          {dialogTitle}
          {children}
          {footer}
        </Animated.View>
      </View>
    );
  }
}

Dialog.defaultProps = {
  rounded: true,
  dialogTitle: null,
  visible: false,
  containerStyle: null,
  animationDuration: 150,
  dialogStyle: null,
  width: null,
  height: null,
  onTouchOutside: () => {},
  onHardwareBackPress: () => false,
  hasOverlay: true,
  overlayOpacity: 0.72,
  overlayPointerEvents: null,
  overlayBackgroundColor: colors.backdrop,
  onShow: () => {},
  onDismiss: () => {},
  footer: null,
  useNativeDriver: true,
};

// What screens use: puts the popup at the top of the app while it's open or closing, and
// takes it away once it has finished closing.
export default class PopupDialog extends Component {
  key = null;

  componentDidMount() {
    if (this.props.visible) this.create();
  }

  componentDidUpdate() {
    if (this.key !== null) portal.update(this.key, this.renderDialog());
    else if (this.props.visible) this.create();
  }

  componentWillUnmount() {
    this.destroy();
  }

  create() {
    // Mount it closed, then open it, so it animates in the same way every time.
    this.key = portal.add(this.renderDialog(false));
    this.showTimer = setTimeout(() => { if (this.key !== null) portal.update(this.key, this.renderDialog()); }, 0);
  }

  destroy() {
    clearTimeout(this.showTimer);
    if (this.key !== null) portal.remove(this.key);
    this.key = null;
  }

  handleDismiss = () => {
    if (this.props.onDismiss) this.props.onDismiss();
    // Reopened while it was closing: keep it.
    if (!this.props.visible) this.destroy();
  };

  renderDialog(visible = !!this.props.visible) {
    return <Dialog {...this.props} onDismiss={this.handleDismiss} visible={visible} />;
  }

  render() {
    return null;
  }
}

// ---- Parts to put inside a popup ------------------------------------------------------------

export function DialogContent({ style, children }) {
  return <View style={[styles.content, style]}>{children}</View>;
}

export function DialogTitle({ title, style = null, textStyle = null, hasTitleBar = true, align = 'center' }) {
  return (
    <View style={[styles.title, { alignItems: POSITIONS[align] }, hasTitleBar && styles.titleBar, style]}>
      <Text style={[styles.titleText, textStyle]}>{title}</Text>
    </View>
  );
}

export function DialogFooter({ style = null, bordered = true, children }) {
  const count = Array.isArray(children) ? children.length : 1;
  // Two buttons sit side by side with a line between them; three or more stack.
  const content = count === 2
    ? Children.map(children, (child, index) => (child ? cloneElement(child, { bordered: index === 1 && bordered }) : child))
    : children;
  return <View style={[count > 2 ? styles.actionsVertical : styles.actionsHorizontal, bordered && styles.footerBorder, style]}>{content}</View>;
}

export function DialogButton({ text, onPress, activeOpacity = 0.6, align = 'center', style = null, textStyle = null, disabled = false, bordered = false }) {
  return (
    <TouchableHighlight
      underlayColor={colors.accentSoft}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={activeOpacity}
      accessibilityRole="button"
      style={[styles.button, { alignSelf: POSITIONS[align] }, bordered && styles.buttonBorder, style]}
    >
      <Text style={[styles.buttonText, disabled && styles.buttonTextDisabled, textStyle]}>{text}</Text>
    </TouchableHighlight>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', zIndex: 1000, elevation: 10 },
  hidden: { top: -10000, left: 0, height: 0, width: 0 },
  dialog: { overflow: 'hidden', backgroundColor: colors.surface },
  framed: { backgroundColor: 'transparent' },
  round: { borderRadius: radius.card },
  content: { paddingLeft: 18, paddingRight: 18, paddingBottom: 24 },
  title: { paddingTop: 20, paddingBottom: 12, paddingLeft: 18, paddingRight: 18, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  titleBar: {},
  titleText: type.heading,
  footerBorder: { borderColor: colors.border, borderTopWidth: hairline },
  actionsVertical: { height: 200, flexDirection: 'column' },
  actionsHorizontal: { flexDirection: 'row' },
  button: { flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center', paddingTop: 16, paddingBottom: 16 },
  buttonBorder: { borderLeftColor: colors.border, borderLeftWidth: hairline },
  buttonText: { fontWeight: '800', fontSize: 16, color: colors.accent },
  buttonTextDisabled: { color: colors.textFaint },
});
