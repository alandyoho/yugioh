import React, { Component } from "react";
import { StyleSheet, PanResponder, Animated, Image, TouchableOpacity, Dimensions, View, Text } from "react-native";
import * as Haptics from 'expo-haptics';
import FadeScaleImage from "./FadeScaleImage"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow } from '../ui/terminal';

export default class RequestAccessToOpponentGraveyard extends Component {
    render() {
        const opp = this.props.user === this.props.host ? this.props.opponent : this.props.host
        return (<DuelWindow style={{ width: "100%", height: "100%", flexDirection: "column", justifyContent: "center", alignItems: "center"}}>
            <Text style={[{ fontSize: 15, color: colors.text, textAlign: "center", paddingHorizontal: 16 }]}>{opp} would like to take a card from your Graveyard.</Text>
            <View style={{
                flexDirection: "row", gap: 10, alignItems: "center", width: "100%", paddingHorizontal: 16, marginTop: 12
            }}>
                <DuelButton variant="secondary" title="Deny" style={{ flex: 1 }} onPress={this.props.dismissRequestAccessToGraveyard} />
                <DuelButton title="Approve" style={{ flex: 1 }} onPress={this.props.approveAccessToGraveyard} />
            </View>
        </DuelWindow>)
    }
}