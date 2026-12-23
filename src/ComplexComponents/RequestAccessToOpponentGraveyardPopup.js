import React, { Component } from "react";
import { StyleSheet, PanResponder, Animated, Image, TouchableOpacity, Dimensions, View, Text } from "react-native";
import * as Haptics from 'expo-haptics';
import FadeScaleImage from "./FadeScaleImage"
import AppButton from '../ui/AppButton';
import { colors, radius, type } from '../ui/theme';

export default class RequestAccessToOpponentGraveyard extends Component {
    render() {
        const opp = this.props.user === this.props.host ? this.props.opponent : this.props.host
        return (<View style={{ width: "100%", height: "100%", flexDirection: "column", justifyContent: "center", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.card }}>
            <Text style={[type.body, { textAlign: "center", paddingHorizontal: 16 }]}>{opp} would like to see your graveyard.</Text>
            <View style={{
                flexDirection: "row", gap: 10, alignItems: "center", width: "100%", paddingHorizontal: 16, marginTop: 12
            }}>
                <AppButton variant="secondary" title="Deny" style={{ flex: 1 }} onPress={this.props.dismissRequestAccessToGraveyard} />
                <AppButton title="Approve" style={{ flex: 1 }} onPress={this.props.approveAccessToGraveyard} />
            </View>
        </View>)
    }
}