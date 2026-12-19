import React, { Component } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import SideMenu from 'react-native-side-menu';
import Icon from '@expo/vector-icons/Feather';

// The side menu used to open only with a swipe from the left edge, which is easy to miss
// and awkward with a mouse. This adds a menu button in the top-left corner that toggles it.
// Swiping still works.
export default class SideMenuWithButton extends Component {
  menu = null;

  toggle = () => {
    if (this.menu) this.menu.openMenu(!this.menu.isOpen);
  };

  render() {
    const { children, ...props } = this.props;
    return (
      <SideMenu ref={(m) => { this.menu = m; }} {...props}>
        <View style={styles.content}>
          {children}
          <TouchableOpacity
            onPress={this.toggle}
            style={styles.button}
            accessibilityRole="button"
            accessibilityLabel="Menu"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Icon name="menu" size={22} color="#FFF" />
          </TouchableOpacity>
        </View>
      </SideMenu>
    );
  }
}

const styles = StyleSheet.create({
  content: { flex: 1 },
  button: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
    elevation: 100,
  },
});
