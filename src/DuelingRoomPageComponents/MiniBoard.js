import React, { Component } from "react"
import { View, Text, StyleSheet, Image, TouchableOpacity } from "react-native"
import { PlayerName } from "../components/NameText"
import { colors } from '../ui/duelTheme';

const CARD_BACK = require("../../assets/default_card.png")

// One player's half of a small copy of the board: Life Points, the Monster and Spell & Trap
// Zones, the graveyard and banished piles, and how many cards are in the hand and Deck. Takes a
// board as server/shared/board-snapshot.js gives it. Used by "Replay Last Turn" and for watching
// a friend's duel.
//   board, name, top (the far side, drawn flipped like the duel screen), size: { w, h }
//   onCard(card): for a tap on a card, if it does something
export default class MiniBoard extends Component {
    renderCard(card, key, size) {
        const style = [{ width: size.w, height: size.h }, styles.zone]
        if (!card) return <View key={key} style={style} />
        const rotate = card.defensePosition ? [{ transform: [{ rotate: "90deg" }] }] : []
        const source = card.set || !card.image ? CARD_BACK : { uri: card.image }
        const { onCard } = this.props
        const Zone = onCard ? TouchableOpacity : View
        return (
            <Zone key={key} style={style} {...(onCard ? { onPress: () => onCard(card), accessibilityRole: "button" } : {})}>
                <Image source={source} style={[card.defensePosition ? { width: size.h - 4, height: size.w - 4 } : { width: size.w - 4, height: size.h - 4 }, ...rotate]} resizeMode="contain" accessibilityLabel={card.set ? "A face-down card" : card.name} />
                {card.materials ? <Text style={styles.badge}>{card.materials}</Text> : null}
            </Zone>
        )
    }
    renderPile(label, pile, size) {
        return (
            <View style={{ alignItems: "center" }}>
                {this.renderCard(pile && pile.top && { ...pile.top, defensePosition: false }, label, size)}
                <Text style={styles.count}>{label} {pile ? pile.count : 0}</Text>
            </View>
        )
    }
    // One player's half of the board. Flipped for the other player, like the duel screen.
    render() {
        const { board, name, top, size } = this.props
        if (!board) return null
        const zones = (row) => <View style={styles.row}>{row.slice(1, 6).map((c, i) => this.renderCard(c, i, size))}</View>
        const monsters = zones(board.m1)
        const spells = zones(board.st)
        const info = (
            <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}><PlayerName username={name} /></Text>
                <Text style={styles.lp}>{board.lifePoints ?? "–"} LP</Text>
                <Text style={styles.count}>Hand {board.hand}{board.deck != null ? ` · Deck ${board.deck}` : ""}</Text>
            </View>
        )
        // Boards of older duels were saved without them.
        const piles = !board.graveyard && !board.banishedZone ? null : (
            <View style={styles.piles}>
                {this.renderPile("GY", board.graveyard, size)}
                {this.renderPile("Banished", board.banishedZone, size)}
            </View>
        )
        return (
            <View style={[styles.side, top && styles.sideTop]}>
                {top ? info : null}
                <View style={styles.sideRow}>
                    <View>{top ? <>{spells}{monsters}</> : <>{monsters}{spells}</>}</View>
                    {piles}
                </View>
                {top ? null : info}
            </View>
        )
    }

}

const styles = StyleSheet.create({
    side: { backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 6 },
    sideTop: {},
    sideRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    row: { flexDirection: "row" },
    zone: { borderWidth: 1, borderColor: colors.border, borderRadius: 4, margin: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
    piles: { marginLeft: 4, gap: 2 },
    badge: { position: "absolute", bottom: 1, right: 1, fontSize: 10, fontWeight: "800", color: colors.onAccent, backgroundColor: colors.accent, borderRadius: 6, paddingHorizontal: 3, overflow: "hidden" },
    info: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 2, paddingVertical: 2 },
    name: { fontSize: 14, fontWeight: "700", color: colors.text, flexShrink: 1 },
    lp: { fontSize: 14, fontWeight: "800", color: colors.accent },
    count: { fontSize: 11, color: colors.textMuted },
})
