import React, { Component } from 'react';
import { Dimensions, StyleSheet, TouchableOpacity, View } from 'react-native';
import DrawerLayout, { DrawerPosition, DrawerType } from 'react-native-gesture-handler/ReanimatedDrawerLayout';
import Icon from '@expo/vector-icons/Feather';

// The side menu: swipe from the left edge, or tap the menu button in the top-left corner.
// Built on gesture-handler's drawer (react-native-side-menu was unmaintained). As before,
// the menu stays put and the screen slides right to reveal it.
//   menu            what to show in the menu (it gets a closeMenu prop)
//   openMenuOffset  how wide the menu is (default: half the screen)
export default class SideMenuWithButton extends Component {
  drawer = null;
  isOpen = false;

  close = () => {
    if (this.drawer && this.isOpen) this.drawer.closeDrawer();
  };

  toggle = () => {
    if (!this.drawer) return;
    if (this.isOpen) this.drawer.closeDrawer();
    else this.drawer.openDrawer();
  };

  render() {
    const { children, menu, openMenuOffset } = this.props;
    return (
      <DrawerLayout
        ref={(d) => { this.drawer = d; }}
        drawerWidth={openMenuOffset || Dimensions.get('window').width / 2}
        drawerPosition={DrawerPosition.LEFT}
        drawerType={DrawerType.BACK}
        edgeWidth={30}
        overlayColor="rgba(0, 0, 0, 0)"
        onDrawerOpen={() => { this.isOpen = true; }}
        onDrawerClose={() => { this.isOpen = false; }}
        renderNavigationView={() => (
          <View style={styles.menu}>
            {React.isValidElement(menu) ? React.cloneElement(menu, { closeMenu: this.close }) : menu}
          </View>
        )}
      >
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
      </DrawerLayout>
    );
  }
}

const styles = StyleSheet.create({
  // Clip to the screen: the home screen parks its opening curtains just off the edges.
  content: { flex: 1, overflow: 'hidden' },
  menu: { flex: 1 },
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
