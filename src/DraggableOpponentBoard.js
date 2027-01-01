import { View, TouchableOpacity, Text } from 'react-native';
import { cardOnTile, zoneStyle } from './utils/screenSize';
import StatBadge from './DuelingRoomPageComponents/StatBadge'
import BlockedZone from './DuelingRoomPageComponents/BlockedZone'
import RestrictionTag from './DuelingRoomPageComponents/RestrictionTag'
import React, { PureComponent } from "react"
import { FadeScaleImage } from "./ComplexComponents"
import * as Haptics from 'expo-haptics';
import { ZoneFrame } from './ui/terminal';
import { banishedFaceDown } from "../server/shared/hidden-cards.js"

class DraggableOpponentBoard extends PureComponent {
    examineCard = (item) => {
        if (item && item["card_images"]) {
            Haptics.impactAsync("heavy")
            if (!item.set) {
                this.props.examineCard(item)
            }
        }
    }
    highlightCard = (location) => {
        this.props.highlightCard(location)
    }
    render() {
        const { boardsRetrieved, thatBanishedZone, thatBoard, thatGraveyard, examineCard, showOpponentPile } = this.props
        const deckTop = boardsRetrieved === true && thatBoard.deckTop && (thatBoard.deckTop.card_images || [])[0] ? thatBoard.deckTop : null
        return (
            <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: "center", alignItems: "flex-end" }}>
                {[1, 2, 3, 4, 5, 6].map(cardIndex => (
                    <View key={cardIndex} style={{ ...styles.viewStyles, borderColor: "transparent" }}>
                    </View>
                ))}
                <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} onPress={() => showOpponentPile("banishedZone")} onLongPress={() => showOpponentPile("banishedZone")} accessibilityRole="button" accessibilityLabel="Opponent's banished cards">
                    {boardsRetrieved === true && thatBanishedZone.length > 0 && <FadeScaleImage source={banishedFaceDown(thatBanishedZone[thatBanishedZone.length - 1]) ? require("../assets/default_card.png") : { uri: thatBanishedZone[thatBanishedZone.length - 1].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                    <ZoneFrame pile label="BAN" count={boardsRetrieved === true ? thatBanishedZone.length : 0} upsideDown />
                </TouchableOpacity>
                <TouchableOpacity style={styles.viewStyles} onLongPress={() => this.examineCard(thatBoard.st[6])} onPress={() => this.highlightCard(["thatBoard", "st", 6])}>
                    <ZoneFrame active={boardsRetrieved === true && thatBoard.st[6].highlighted} label="FIELD" upsideDown />
                    {boardsRetrieved === true && thatBoard.st[6].exists && <FadeScaleImage item={thatBoard.st[6]} source={{ uri: thatBoard.st[6].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                </TouchableOpacity>
                {[1, 2, 3, 4, 5].map(cardIndex => (
                    <TouchableOpacity key={cardIndex} style={styles.viewStyles} onLongPress={() => this.examineCard(thatBoard.m1[cardIndex])} onPress={() => this.highlightCard(["thatBoard", "m1", cardIndex])}>
                    <ZoneFrame active={boardsRetrieved === true && thatBoard.m1[cardIndex].highlighted} upsideDown />
                        {boardsRetrieved === true && <BlockedZone slot={thatBoard.m1[cardIndex]} upsideDown />}
                        {boardsRetrieved === true && thatBoard.m1[cardIndex].exists && <FadeScaleImage item={thatBoard.m1[cardIndex]} source={{ uri: thatBoard.m1[cardIndex].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                        {/* An Xyz Monster's material count. The board is drawn upside down, so the number is turned back. */}
                        {boardsRetrieved === true && thatBoard.m1[cardIndex].exists && (thatBoard.m1[cardIndex].xyzMaterials || []).length > 0 &&
                            <View pointerEvents="none" accessibilityLabel={`${thatBoard.m1[cardIndex].xyzMaterials.length} Xyz Materials`} style={{ position: "absolute", right: 2, bottom: 2, width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: "#FFF", backgroundColor: "#B8860B", justifyContent: "center", alignItems: "center", transform: [{ rotate: "180deg" }] }}>
                                <Text style={{ fontSize: 13, fontWeight: "bold", color: "#FFF" }}>{thatBoard.m1[cardIndex].xyzMaterials.length}</Text>
                            </View>}
                        {boardsRetrieved === true && this.props.statsAt && <StatBadge stats={this.props.statsAt(cardIndex)} upsideDown />}
                        {boardsRetrieved === true && <RestrictionTag card={thatBoard.m1[cardIndex]} turn={this.props.turn} context={this.props.restrictionContext} upsideDown />}
                    </TouchableOpacity>))}
                <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} onPress={() => showOpponentPile("graveyard")} onLongPress={() => showOpponentPile("graveyard")} accessibilityRole="button" accessibilityLabel="Opponent's Graveyard">
                    {boardsRetrieved === true && thatGraveyard.length > 0 && <FadeScaleImage source={{ uri: thatGraveyard[thatGraveyard.length - 1].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                    <ZoneFrame pile label="GY" count={boardsRetrieved === true ? thatGraveyard.length : 0} upsideDown />
                </TouchableOpacity>
                <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }}  >
                    <FadeScaleImage source={require("../assets/default_card.png")} resizeMode={"contain"} style={cardOnTile()} />
                    <ZoneFrame pile upsideDown />
                </TouchableOpacity>
                {[1, 2, 3, 4, 5].map(cardIndex => (<TouchableOpacity key={cardIndex} style={styles.viewStyles} onLongPress={() => this.examineCard(thatBoard.st[cardIndex])} onPress={() => this.highlightCard(["thatBoard", "st", cardIndex])}>
                    <ZoneFrame active={boardsRetrieved === true && thatBoard.st[cardIndex].highlighted} upsideDown />
                    {boardsRetrieved && <BlockedZone slot={thatBoard.st[cardIndex]} upsideDown />}
                    {boardsRetrieved && thatBoard.st[cardIndex].exists && <FadeScaleImage item={thatBoard.st[cardIndex]} source={{ uri: thatBoard.st[cardIndex].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                    {boardsRetrieved === true && <RestrictionTag card={thatBoard.st[cardIndex]} turn={this.props.turn} context={this.props.restrictionContext} upsideDown />}
                </TouchableOpacity>))}
                {/* Their Deck; its top card is face-up while Convulsion of Nature turns it over (thatBoard.deckTop). */}
                <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} disabled={!deckTop} onPress={this.props.onDeckTop} accessibilityLabel={deckTop ? `Top card of their Deck: ${deckTop.name}` : undefined}>
                    <FadeScaleImage source={deckTop ? { uri: deckTop.card_images[0].image_url_small } : require("../assets/default_card.png")} resizeMode={"contain"} style={cardOnTile()} />
                    <ZoneFrame pile upsideDown />
                </TouchableOpacity>
            </View>
        )
    }
}
export default DraggableOpponentBoard

// A field zone, sized from the window each time it is drawn (see utils/screenSize).
const styles = {
    get viewStyles() { return zoneStyle() }
}