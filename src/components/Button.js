import React, { Component } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { theme } from '../constants';
import { colors as ui, radius } from '../ui/theme';

class Button extends Component {
  render() {
    const {
      style,
      opacity,
      gradient,
      color,
      startColor,
      endColor,
      end,
      start,
      locations,
      shadow,
      children,
      ...props
    } = this.props;

    const buttonStyles = [
      styles.button,
      shadow && styles.shadow,
      color && styles[color], // predefined styles colors for backgroundColor
      color && !styles[color] && { backgroundColor: color }, // custom backgroundColor
      style,
    ];

    // The old gradient buttons are now the theme's filled plum (src/ui/theme.js), and the white
    // ones with a shadow are its plum outline. Plain white ones are text-only links.
    const variantStyle = gradient ? styles.filled : shadow ? styles.outline : (!this.props.color || this.props.color === theme.colors.white) ? styles.link : null;
    const finalStyles = [styles.button, color && !gradient && !shadow && color !== theme.colors.white && (styles[color] || { backgroundColor: color }), variantStyle, style];
    return (
      <TouchableOpacity style={finalStyles} activeOpacity={opacity || 0.8} {...props}>
        {children}
      </TouchableOpacity>
    )
  }
}
Button.defaultProps = {
  startColor: theme.colors.primary,
  endColor: theme.colors.secondary,
  start: { x: 0, y: 0 },
  end: { x: 1, y: 1 },
  locations: [0.1, 0.9],
  opacity: 0.8,
  color: theme.colors.white,
}

export default Button;

const styles = StyleSheet.create({
  button: {
    borderRadius: radius.control,
    height: 48,
    justifyContent: 'center',
    marginVertical: theme.sizes.padding / 3,
  },
  shadow: {
    shadowColor: theme.colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
  },
  filled: { backgroundColor: ui.accent },
  outline: { backgroundColor: ui.surface, borderWidth: 1.5, borderColor: ui.accent },
  link: { backgroundColor: 'transparent' },
  accent: { backgroundColor: theme.colors.accent, },
  primary: { backgroundColor: theme.colors.primary, },
  secondary: { backgroundColor: theme.colors.secondary, },
  tertiary: { backgroundColor: theme.colors.tertiary, },
  black: { backgroundColor: theme.colors.black, },
  white: { backgroundColor: theme.colors.white, },
  gray: { backgroundColor: theme.colors.gray, },
  gray2: { backgroundColor: theme.colors.gray2, },
  gray3: { backgroundColor: theme.colors.gray3, },
  gray4: { backgroundColor: theme.colors.gray4, },
});