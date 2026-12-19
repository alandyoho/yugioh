import React, { Component } from 'react';
import { Animated, StyleSheet, Text, View, Dimensions } from 'react-native';
import NumericInput from 'react-native-numeric-input'

import { RectButton } from 'react-native-gesture-handler';

import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Reanimated, { useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import Icon from '@expo/vector-icons/MaterialIcons';
import CustomText from "./CustomText"


// Delete button revealed when the row is swiped left; the icon grows as the row is dragged.
const DeleteAction = ({ drag, onPress }) => {
    const iconStyle = useAnimatedStyle(() => ({
        transform: [{ scale: interpolate(drag.value, [-80, 0], [1, 0], Extrapolation.CLAMP) }],
    }));
    return (
        <RectButton style={styles.rightAction} onPress={onPress}>
            <Reanimated.View style={[styles.actionIcon, iconStyle]}>
                <Icon name="delete-forever" size={30} color="#fff" />
            </Reanimated.View>
        </RectButton>
    );
};


const Row = ({ item, updateCardQuantity, username, selectedDeck }) => (
    <View style={styles.rectButtonContainer}>
        <View style={styles.rectButton} >
            <CustomText style={styles.fromText}>{item.name}</CustomText>
            <NumericInput
                containerStyle={{ left: 20, top: 0 }}
                initValue={item.quantity}
                onChange={value => updateCardQuantity({ value: value, card: item, username: username, deck: selectedDeck })}
                onLimitReached={(isMax, msg) => console.log("limit")}
                minValue={1}
                maxValue={3}
                totalWidth={120}
                totalHeight={20}
                iconSize={25}
                step={1}
                editable={false}
                valueType='real'
                rounded
                textColor='#B0228C'
                iconStyle={{ color: 'white' }}
                rightButtonBackgroundColor="rgb(130, 69, 91)"
                leftButtonBackgroundColor="rgb(130, 69, 91)" />
            <CustomText style={styles.dateText}>
                {'❭'}
            </CustomText>
        </View>
    </View>
);

export default class AppleStyleSwipeableRow extends Component {
    renderRightActions = (progress, drag) => <DeleteAction drag={drag} onPress={this.close} />;
    updateRef = ref => {
        this._swipeableRow = ref;
    };
    close = async () => {
        await this.props.deleteCard(this.props.item)
        this._swipeableRow.close();
    };
    render() {
        const { children } = this.props;
        return (
            <Swipeable
                ref={this.updateRef}
                friction={2}
                rightThreshold={40}
                renderRightActions={this.renderRightActions}>
                <Row item={this.props.item} updateCardQuantity={this.props.updateCardQuantity} username={this.props.username} selectedDeck={this.props.selectedDeck} />


            </Swipeable>
        );
    }
}

const styles = StyleSheet.create({
    leftAction: {
        flex: 1,
        backgroundColor: '#388e3c',
        justifyContent: 'center',
    },
    actionIcon: {
        width: 30,
        marginHorizontal: 10,
    },
    rightAction: {
        alignItems: 'flex-end',
        backgroundColor: '#dd2c00',
        flex: 1,
        justifyContent: 'center',
    },
    rectButton: {
        // flex: 1,
        // width: Dimensions.get("window").width * 0.80,
        
        // paddingVertical: 10,
        // paddingHorizontal: 20,
        // justifyContent: 'space-between',
        flexDirection: 'column',
        
        shadowColor: 'grey',
        backgroundColor: "#FFF",
        shadowOffset: { height: 0.25, width: 0.25 },
        shadowOpacity: 0.8,
        shadowRadius: 2.5,
        borderRadius: 2.5,
        width: Dimensions.get("window").width * 0.90,
        height: 41,
        // alignSelf: "center",
        // top: 94,
        // justifyContent: "center",
        // zIndex: 10,
    },
    rectButtonContainer: {
        width: Dimensions.get("window").width,
        flex: 1,
        height: 60,
        paddingVertical: 10,
        paddingHorizontal: 20,
        justifyContent: 'space-between',
        flexDirection: 'column',
        backgroundColor: 'white',
    },
    separator: {
        backgroundColor: 'rgb(200, 199, 204)',
        height: StyleSheet.hairlineWidth,
    },
    fromText: {
        fontWeight: 'bold',
        backgroundColor: 'transparent',
        fontSize: 18,
        left: 20
    },
    messageText: {
        color: '#999',
        backgroundColor: 'transparent',
        fontSize: 15
    },
    dateText: {
        backgroundColor: 'transparent',
        position: 'absolute',
        right: 20,
        top: 10,
        color: '#999',
        fontWeight: 'bold',
    },
});