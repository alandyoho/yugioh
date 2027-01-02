import { sameCopy, uidOf, copyKey, isIt, hasIt } from "../server/shared/copies.js"
import { changedMeanwhile, sourceNow } from "../server/shared/left-while-choosing.js"
import { detachFromChosen, standIns, standInProblem, useStandIns } from "../server/shared/xyz.js"
import { clearWorldOn } from "../server/shared/clear-world.js"
import React, { Component } from "react"
import { StyleSheet, View, Dimensions, AppState, Image, Animated, ImageBackground, ActivityIndicator, FlatList as RNFlatList, TouchableOpacity as RNTouchableOpacity } from 'react-native';
import { DuelText as Text } from './components/NameText';
import { setDuelPlayers, duelText } from './utils/playerNames';
import Alert, { showMenu } from './components/duelAlert';
import { legalZones } from './utils/legalZones';
import { openPrompt } from './utils/openPrompt';
import { waitingFor } from '../server/shared/waiting';
import { unstickable } from '../server/shared/unstick';
import { playOptions, isTokenCard } from './utils/playOptions';
import { setDoubleSwipe } from './utils/doubleSwipe';
import { FadeScaleImage, DraggableCardInHand, DraggableCardInPopup, DraggableCardOnField, RequestAccessToOpponentGraveyardPopup } from "./ComplexComponents"
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { createUser, updateSelectedDeck } from "./actions"
import { ROOM_HEARTBEAT_MS, keepRoomAlive, retrieveCardsFromDeck, retrieveDeckInfo, leaveDuel, alterBoard as saveZone, alterLinkZone, requestAccessToGraveyard, dismissRequestAccessToGraveyard, approveAccessToGraveyard, updateLifePoints as saveLifePoints, highlightCard, requestAccessToHand, dismissRequestAccessToHand, approveAccessToHand } from "../backend/methods"
import { firestore, inviteBot, duelDeck, duelAction, requestRematch, requestDraw, nudgeOpponent, listPlayers, myRank } from "../backend/client"
import { TouchableOpacity, FlatList } from 'react-native-gesture-handler';
import { GameLogic } from "./DuelingRoomPageComponents"
import BotLevels from "./DuelingRoomPageComponents/BotLevels"
import DuelStatus, { nextPhaseOf } from "./DuelingRoomPageComponents/DuelStatus"
import { LifePointsCounter, LifePointsCalculator } from "./DuelingRoomPageComponents/LifePoints"
import BattleDialog from "./DuelingRoomPageComponents/BattleDialog"
import AttackResponse from "./DuelingRoomPageComponents/AttackResponse"
import SummonResponse from "./DuelingRoomPageComponents/SummonResponse"
import ActivationResponse from "./DuelingRoomPageComponents/ActivationResponse"
import { forOtherPlayer, canBecomeTarget, findActivationResponses, payResponse, linkFor, activationKind, summonsByEffect, unanswerable, sealedBy, monstersOnlyAnswer, shutTargets, BECAME, discardFits, chainEffects, chainCosts, chainPayable, withoutCosts, paidCard, tributeOptions, banishOptions } from "../server/shared/activation-responses"
import BlockedZone from "./DuelingRoomPageComponents/BlockedZone"
import { vacant, blockable, zoneWords, neighbours } from "../server/shared/blocked-zones.js"
import { mustAttack } from "../server/shared/forced-attacks.js"
import { chainMin, chainProblem, atLink } from "../server/shared/chain-links.js"
import { HAND_SHOWN } from "../server/shared/top-rules.js"
import { replayNeeded, replayWrite, chosenAgain } from "../server/shared/attack-replay"
import { baited } from "../server/shared/bait-doll"
import { lockedOut } from "../server/shared/lockdown"
import { attackCosts, attackCostProblem, attackCostWords, attackCostTotal, lastingExtraNormal, fewerTributes, setsFaceUp } from "../server/shared/lasting-rules"
import { contactFusion, contactMaterials } from "../server/shared/extra-summon"
import { resolveUpkeep, upkeepOptions } from "../server/shared/upkeep"
import { findSummonResponses, summonFits, paySummonResponse, summonLink, summonTributeOptions, summonDiscardOptions, turnedUp } from "../server/shared/summon-responses"
import { attackStaysFree, lockProblems, xyzLevelLock, effectActions, damageTurned, NAME_LOCK } from "../server/shared/turn-locks"
import { simpleLockProblems, handLimit } from "../server/shared/simple-rules"
import { handTrapProblem, handTrapLock, handTrapOffer, maxxDraws } from "../server/shared/hand-traps"
import { swapProblem, swappable, choiceFor } from "../server/shared/creature-swap"
import { savingIn, choosingInstead } from "../server/shared/saving"
import { INFERNO, isInferno, infernoProblem, faceUpMonsters, momentMonster } from "../server/shared/inferno"
import { activatesFromHand, placeFromHand } from "../server/shared/from-hand"
import { takesNoDamage, canConscript, SPECIAL_CARDS, namedMaterials, VIRUS_TRIBUTE, virusTributes, skipsDraw, extraNormalSummon, extraTimes, FUTURE_FUSION, skipNextDraw } from "../server/shared/special-flips"
import { fieldRuleProblems } from "../server/shared/field-rules"
import { djinnsIn, ritualWith } from "../server/shared/ritual-grants"
import { picksArcana } from "../server/shared/top-rules"
import { withCounters } from "../server/shared/counters"
import { ownChains, payOwnChain } from "../server/shared/own-chain.js"
import { lastCounterAt, lastCounterBattle, clashBattle, shotBattle, juniorBattle, redirectWrite, tradeForAttack, lendForAttack, fieldChoices, findResponses, applyResponse, applyModifiers, aimsAtAttacker, aimOf, battleModWrite } from "../server/shared/attack-responses"
import ChoiceDialog from "./DuelingRoomPageComponents/ChoiceDialog"
import CardReveal from "./DuelingRoomPageComponents/CardReveal"
import SearchedCards from "./DuelingRoomPageComponents/SearchedCards"
import AsyncStorage from '@react-native-async-storage/async-storage'
import { currentStats, withCurrentStats, isEquipSpell, parseTemporaryBoosts, boostTargets, canBoost, battleStats } from "../server/shared/stats"
import { findBattleTricks, useBattleTrick, damageStepOptions, battleEffectUsedWrite } from "../server/shared/battle-tricks"
import DamageStepDialog from "./DuelingRoomPageComponents/DamageStepDialog"
import { upOnField, needsProblem, totalLevelProblem, totalLevelPossible, withCount, movedNone, tossFor, matchesFilter, declaredFilter, withoutOne } from "../server/shared/card-actions"
import { drawChoices } from "../server/shared/normal-draw"
import { targetsNeeded, prisonerOf, evenSplitMost, tieCard, notePaid, controlsNow, ownsNow, copyableEffects, fusionProblem, mayBeMaterial, canFuse, chateauSaves, levelOf, extraKinds, ALL_TYPES, ALL_ATTRIBUTES, boardNeedsProblem, deckNeedsProblem, attackStepProblem, parseActions, isGemini, describeStep, sayStep, sayWords, candidates, unpaidTribute, tokenRoom, counterProblem, counterLoan, applyStep, leavesAfterUse, fusionMaterials, effectsUsableFrom, countOf, usedAlready, useEntry, usedWhileUp, timingProblem, handNeedsProblem, materialNeedsProblem, ownNeedsProblem, banishCostProblem, lpChange, activationTimingProblem, markWhileUp, triggeredEffects } from "../server/shared/card-actions"
import { momentHolds } from "../server/shared/moments"
import { aimedEffect } from "../server/shared/quick-answers"
import { findTriggers, ownAttackTraps, damageTaken } from "../server/shared/triggers"
import { withTokenPictures, boardTokenPicture } from "./utils/tokens"
import ActionPickDialog from "./DuelingRoomPageComponents/ActionPickDialog"
import NamePickDialog from "./DuelingRoomPageComponents/NamePickDialog"
import searchCards from "./api/searchCards"
import { backToTheirDeck, theirDeckField } from "../server/shared/their-deck"
import { canEquip } from "../server/shared/equip-targets"
import EquipDialog from "./DuelingRoomPageComponents/EquipDialog"
import PickCardsDialog from "./DuelingRoomPageComponents/PickCardsDialog"
import SideDeckDialog from "./DuelingRoomPageComponents/SideDeckDialog"
import PileDialog from "./DuelingRoomPageComponents/PileDialog"
import ReplayDialog from "./DuelingRoomPageComponents/ReplayDialog"
import StatBadge from "./DuelingRoomPageComponents/StatBadge"
import { canAttack, resolveBattle, battleWrite } from "./utils/battle"
import { laterIds, laterEntry, locksThroughEnd } from "../server/shared/later"
import { materialBlock, handMaterials, attackProblems, attacksDirectly, phaseProblem, summonProblems, locksFromUsing, activeLocks, describeRestrictions, tributeBlock, attacksAllowed, monsterEffectsBlocked, opponentLock, selfLock, lockModifiers, raihoOver, RAIHO_DISCARD, markOf, spiritSwap, swapped } from "../server/shared/restrictions"
import RestrictionTag from "./DuelingRoomPageComponents/RestrictionTag"
import SideMenu from "./ComplexComponents/SideMenuWithButton"
import CustomSideMenu from "./SideMenu"
import CardDetail from "./DuelingRoomPageComponents/CardDetail"
import { setDuelOnScreen } from "./utils/pushNotifications"
import Dialog, { DialogContent, SlideAnimation } from './components/Dialog';
import DraggableOpponentBoard from "./DraggableOpponentBoard"
import * as Haptics from 'expo-haptics';
import CardFlip from './react-native-card-flip';
import ShakeEventExpo from "./ShakeGestureLogic"
import setNativeProps from './utils/setNativeProps';
import removeFirst from './utils/removeFirst';
import { zoneFromMeasure, LIFT_GAP } from './utils/dropZone';
import { Asset } from 'expo-asset';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { zoneStyle, windowSize, boardLayout, cardOnTile, overTile, HAND_SPACE } from './utils/screenSize';
import { DuelButton, DuelWindow, palette, MazeBackdrop, terminalText, ZoneFrame } from './ui/terminal';
import { isExtraDeckCard } from './utils/extraDeck';
const isTrapCard = (card) => !!(card && /Trap/.test(card.type || "") && !/Monster/.test(card.type || ""))
// Beast King Barbaros: "You can Tribute 3 monsters to Tribute Summon (but not Set) this card."
// Cloudian - Nimbusman.
const ANY_WATER = /You can Tribute any number of WATER monsters for the Tribute Summon of this card/i
const MAY_USE_THREE = /You can Tribute 3 monsters to Tribute Summon/i
const trapActivatesFromHand = (card, board) => /activate this card from your hand/i.test((card && card.desc) || "") && handTrapCondition(card, board)
import { isXyzMonster, xyzRequirement, xyzRequirementFor, countText, materialProblem, asMaterials } from './utils/xyz';
import { attachOptions, attachMaterials } from '../server/shared/attach-material';
import { tributesNeeded, canSkipTributes, asTributed, noTributeAtk, noTributeDef, noTributeLevel, noAttackWhenSummonedFromHand, tributeWorth, necroshadeIndex, handTrapCondition } from './utils/tribute';
import { isRitualMonster, isRitualSpell, spellFits, findRitualSpell, ritualRequirement, ritualProblems, ritualPay, levelSum, requirementWords, ritualFromDeck, ritualFromField, ritualHalves, halveRitual } from './utils/ritual';
import { positionProblems, nextPosition, changeName } from './utils/position';
import { isSynchroMonster, isTuner, synchroRequirement, synchroMaterialProblem, synchroProblems, asDeclaredType, levelTotal, requirementText, synchroSets } from './utils/synchro';
import { colors } from './ui/duelTheme';
// Room the phone's status bar and camera cutout take at the top. The card popups (graveyard,
// banished zone, deck, extra deck) start below it so their drop bands aren't hidden.
// The most cards a player can end their turn holding.
const HAND_LIMIT = 6
// Space between each player's Life Points and the zones around it.
const LP_GAP = 8, LP_WIDTH = 84
const TOP_INSET = (initialWindowMetrics && initialWindowMetrics.insets.top) || 0
// Height of the Xyz Material pictures under an examined card.
// The Deck, Extra Deck, graveyard and banished popups show their cards in a grid in the top half
// of the screen, a page at a time: left to right, then down, then swipe sideways for the next
// page. Sideways paging (not scrolling up and down) keeps a downward drag free for pulling a
// card out of the popup onto the board.
const PILE_GRID_HEADER = 36
const pileGridLayout = () => {
    const { width, height } = Dimensions.get("window")
    const gap = 8, pad = 12, cols = width >= 600 ? 6 : 4
    const top = TOP_INSET + 6 + PILE_GRID_HEADER
    const space = height * 0.50 - 6 - PILE_GRID_HEADER - 24
    let w = Math.floor((width - 2 * pad - (cols - 1) * gap) / cols)
    let h = Math.round(w * 1.46)
    let rows = Math.max(1, Math.floor((space + gap) / (h + gap)))
    // On a tall screen, one more row of slightly smaller cards fits.
    const smaller = Math.floor((space - rows * gap) / (rows + 1))
    if (smaller >= h * 0.85) {
        rows += 1
        h = smaller
        w = Math.floor(h / 1.46)
    }
    // Centred: smaller cards leave some width over.
    const padX = Math.floor((width - cols * w - (cols - 1) * gap) / 2)
    return { cols, rows, perPage: cols * rows, w, h, gap, pad, padX, top }
}
// The picture of a Deck's top card while Convulsion of Nature has it face-up, or null.
const deckTopImage = (board) => { const c = board && board.deckTop, p = c && c.card_images && c.card_images[0]; return p ? { uri: p.image_url_small } : null }
const PILE_TITLES = { ExtraDeckView: "Extra Deck", SendToGraveyard: "Graveyard", SendToBanishedZone: "Banished", MainDeckView: "Deck" }
// Size of the card drawn under your finger while dragging it from your hand.
const DRAGGED_CARD_WIDTH = 60
const DRAGGED_CARD_HEIGHT = 120
// A generic Token card ("Doomsday Token", from YGOPRODeck): it can be used as any Token.
const TOKEN_IMAGE = Asset.fromModule(require('../assets/token_card.jpg')).uri;

// "gains 700 ATK until the end of the turn", for the duel screen's questions.
const describeBoost = (boost) => {
    const part = (n, w) => (n ? `${n > 0 ? "gains" : "loses"} ${Math.abs(n)} ${w}` : "")
    const change = boost.atk && boost.atk === boost.def ? part(boost.atk, "ATK/DEF") : [part(boost.atk, "ATK"), part(boost.def, "DEF")].filter(Boolean).join(" and ")
    const until = { turn: "until the end of the turn", battle: "until the end of the Battle Phase", nextTurn: "until the end of the opponent's next turn" }[boost.until]
    return `${change} ${until}`
}

// Shaking the phone takes back your last move (undoLastMove). Every board write on this screen
// goes through these, so the screen knows whether a write belongs to the move being made.
let activeScreen = null
const alterBoard = (obj) => { if (activeScreen) activeScreen.noteWrite([obj.location && obj.location[0]]); return saveZone(obj) }
const updateLifePoints = (obj) => { if (activeScreen) activeScreen.noteWrite(["lifePoints"]); return saveLifePoints(obj) }

// What a move is: a drop of a card somewhere, or what a dialog it opened finishes.
const MOVES = ["manageCardInPopup", "manageCardOnField", "manageCardInHand", "flipCardPosition", "runEffect", "finishEquip", "finishXyzSummon", "attachXyzMaterial", "finishTributeSummon"]
// Duel fields that mean the duel moved on (a turn, a phase, an attack): a move from before can't be taken back.
const duelMoment = (duel) => JSON.stringify(duel ? [duel.turn, duel.phase, duel.pendingAttack || null, duel.battle || null, duel.attacks || null, duel.result || null] : null)
const ZONES = ["m1", "st", "hand", "graveyard", "banishedZone", "lifePoints"]
const zonesOf = (board) => JSON.stringify(ZONES.map(k => board && board[k]))

// How long a question can wait without being answered before the turn box offers to show it again.
const PROMPT_STUCK_MS = 8000

class DraggableDuelingRoomPage extends Component {
    constructor() {
        super()
        // Each move is recorded, so a shake can take back the last one.
        for (const name of MOVES) {
            const run = this[name]
            this[name] = (...args) => this.asMove(() => run(...args))
        }
        this.state = {
            selectedDeck: "",
            thisBoard: "",
            thatBoard: "",
            mainDeck: [],
            extraDeck: [],
            guestBoard: {},
            hostBoard: {},
            linkZones: [],
            hostedBy: "",
            invitingBot: false,
            duel: null,
            advancingPhase: false,
            lifePointsCalculator: null,
            battle: null,
            attackHover: false,
            answeringAttack: false,
            botInvited: false,
            host: "",
            opponent: "",
            opponentData: null,
            ranks: {}, // { username: rank }, for the rings around both pictures
            hosting: null,
            boardsRetrieved: false,
            initializeNewGame: true,
            handZoneHeight: 200,
            coords: [],
            popupZoneCoords: [],
            dragBegin: false,
            draggedCard: null,
            examinedCard: null,
            popupOverlayOpacity: 0.5,
            popupOpacity: 1,
            popupBackgroundColor: colors.surface,
            overlayBackgroundColor: "#000",
            popupFontColor: colors.text,
            inDreamState: false,
            examinePopupVisible: false,
            // An Xyz Summon in progress: { card, anchor, chosen: [zone indexes], requirement }
            xyzSummon: null,
            minimizedPrompt: null, // the prompt put aside with "View the Board" (utils/openPrompt.js)
            choicePick: null, // askChoiceNow: { title, message, answers, resolve }
            tributeSummon: null,
            promptsQueued: 0,
            synchroSummon: null,
            ritualSummon: null,
            replayVisible: false,
            handDiscard: null,
            mainDeckPopupVisible: false,
            graveyardPopupVisible: false,
            extraDeckPopupVisible: false,
            banishedZonePopupVisible: false,
            opponentPile: null, // "graveyard" or "banishedZone" while you look through your opponent's
            lifePointsCircleExpanded: false,
            requestingAccessToHand: false,
            hasBeenFlippedBefore: false
        }
        this.popupBackgroundColor = new Animated.Value(0)
        this.waitingForOpponentViewOpacity = new Animated.Value(0.88)
        this.damageFlash = new Animated.Value(0)
        this.popupBackgroundColorOpacity = colors.surface
        this.popupOpacity = 1
    }
    async componentDidMount() {
        setDoubleSwipe(true)
        // The field is sized from the window when it's drawn: redraw it whenever the window
        // changes size, and when the app comes back on screen, in case the size read while it
        // was away was wrong.
        const redraw = () => { const { width, height } = windowSize(); this.setState({ windowKey: `${width}x${height}` }) }
        this.windowSizeListener = Dimensions.addEventListener("change", redraw)
        this.appStateListener = AppState.addEventListener("change", (next) => { if (next === "active") redraw() })
        // const sensorsEnabled = await Accelerometer.isAvailableAsync()
        activeScreen = this
        ShakeEventExpo.addListener(() => {
            this.undoLastMove()
        });
        // console.log("sensors??", sensorsEnabled)
        this.setState({ waitingForOpponentPopupVisible: true })
        // Which of your duels this is: whoever opened the screen says, or your profile does.
        const room = this.props.navigation.getParam("room", "")
        const { hostedBy, hosting } = room ? { hostedBy: room, hosting: !!this.props.navigation.getParam("hosting", false) } : await retrieveDeckInfo(this.props.user.username)
        if (this.closed) return
        this.listenForGameChanges({ hostedBy: hostedBy, hosting: hosting, initializeNewGame: true })
    }
    respondToOpponentRequest = (response) => {
        if (response === "Approve") {
            approveAccessToHand({ hostUsername: this.state.hostedBy, board1: this.state.thisBoard, board2: this.state.thatBoard })
            setTimeout(() => {
                dismissRequestAccessToHand({ hostUsername: this.state.hostedBy, board1: this.state.thisBoard, board2: this.state.thatBoard })
            }, 3000)

        } else {
            dismissRequestAccessToHand({ hostUsername: this.state.hostedBy, board1: this.state.thisBoard, board2: this.state.thatBoard, declinedBy: this.props.user.username })
        }
        this.setState({ requestingAccessToHand: false })

    }
    flipOpponentHand = () => {
        const opponentHandLength = this.state[this.state.thatBoard].hand.length
        if (!this.state.hasBeenFlippedBefore) {
            for (let i = 0; i < opponentHandLength; i++) {
                this[`opponentHand${i}`].flip()
            }
            this.setState({ hasBeenFlippedBefore: true })
        }
        for (let i = 0; i < opponentHandLength; i++) {
            this[`opponentHand${i}`].flip()
        }
        setTimeout(() => {
            for (let i = 0; i < opponentHandLength; i++) {
                this[`opponentHand${i}`].flip()
            }
        }, 8000)

    }
    listenForGameChanges = ({ hostedBy, hosting }) => {
        if (hostedBy === "") {
            hostedBy = this.props.user.username
        }
        // Your own room is always yours to host: a hosting flag read before it was saved (a new duel
        // right after leaving one) would otherwise put you on the guest's side of your own board.
        if (hostedBy === this.props.user.username) hosting = true
        const thisBoard = hosting ? "hostBoard" : "guestBoard"
        const thatBoard = hosting ? "guestBoard" : "hostBoard"
        // Kept on the instance too: a room update can arrive before React applies this state, and
        // the Deck requests it starts need the room right away.
        this.hostedBy = hostedBy
        setDuelOnScreen(hostedBy)
        this.setState({ hosting, hostedBy, thisBoard, thatBoard })
        this.stopListeningToRoom()
        if (hosting) {
            keepRoomAlive(hostedBy)
            this.roomHeartbeat = setInterval(() => keepRoomAlive(hostedBy), ROOM_HEARTBEAT_MS)
        }
        this.unsubscribeFromRoom = firestore.collection("rooms").doc(hostedBy)
            .onSnapshot(async doc => {
                if (doc.exists) {
                    const room = doc.data()
                    // What this update did to your cards: their "If this card is sent to the GY:"
                    // and the like are offered (not after a move was taken back).
                    const seenBefore = this.lastRoom
                    this.lastRoom = room
                    const undone = room.duel && Array.isArray(room.duel.log) && room.duel.log.slice(-6).some(l => l && / took back their last move\.$/.test(l.text) && !(seenBefore && seenBefore.duel && (seenBefore.duel.log || []).some(o => o && o.at === l.at && o.text === l.text)))
                    const sameDuel = !!(seenBefore && seenBefore.duel && room.duel && seenBefore.duel.startedAt === room.duel.startedAt)
                    if (seenBefore && thisBoard && !undone && sameDuel) {
                        // For a Trap you activate because of it (Damage Condenser): the damage you last took.
                        const hurt = damageTaken(seenBefore, room, { me: this.props.user.username, board: thisBoard })
                        if (hurt) this.tookDamage = { ...hurt, turn: room.duel.turn }
                        const found = findTriggers(seenBefore, room, { me: this.props.user.username, board: thisBoard })
                        const inferno = this.infernoOffer(seenBefore, room, thisBoard)
                        if (found.length || inferno) this.queueTriggers([...found.filter(t => !t.effect.needsOwned || ownsNow({ ifOwns: t.effect.needsOwned }, room[thisBoard], this.state.mainDeck)), ...(inferno ? [inferno] : [])])
                    }
                    const { opponent, host, linkZones } = room
                    // Each deck's Tokens show the picture its owner picked in the deck builder.
                    const guestBoard = withTokenPictures(room.guestBoard, boardTokenPicture(room.guestBoard, TOKEN_IMAGE))
                    const hostBoard = withTokenPictures(room.hostBoard, boardTokenPicture(room.hostBoard, TOKEN_IMAGE))
                    // A rematch (server/src/rematch.js): the boards start over and the Deck is dealt again.
                    const wasDuel = this.state.duel
                    const rematchStarted = !!(wasDuel && room.duel && wasDuel.startedAt !== room.duel.startedAt && this.openingHandDealt)
                    if (rematchStarted) {
                        this.loadRanks()
                        this.openingHandDealt = false
                        this.lastMove = null
                    }
                    this.setState({ guestBoard, hostBoard, opponent, host, linkZones, rematch: Array.isArray(room.rematch) ? room.rematch : [], match: room.match || null, engine: room.engine || [], duel: room.duel || null, invited: room.invited || "", inviteDeclined: !!room.inviteDeclined, boardsRetrieved: true }, () => { this.maybeAutoDraw(); this.maybeFutureFusion() })
                    // Standby Phase payments to choose (server/shared/upkeep.js).
                    if (room.duel && Array.isArray(room.duel.upkeep) && room.duel.upkeep.length && room.duel.turnPlayer === this.props.user.username) setTimeout(() => this.answerUpkeep(), 300)
                    if (thisBoard) this.refreshDeckIfChanged(room)
                    if (seenBefore && sameDuel && !undone) this.watchForHandTraps(seenBefore, room)
                    if (thisBoard && !seenBefore) this.pickUpWhereLeft(room)
                    if (thisBoard && sameDuel) this.noteUnstuck(seenBefore.duel, room.duel)
                    if (thisBoard) this.closeChoicePrompt(room)
                    if (thisBoard && room.duel && room.duel.pendingChoice) this.answerChoice(room)
                    if (thisBoard) this.answerSaving(room)
                    if (thisBoard && sameDuel) this.watchChain(room)
                    if (thisBoard && sameDuel) this.runMandatoryBattleEffects(room)
                    if (thisBoard) this.syncAlwaysAsk(room)
                    if (thisBoard && room.duel && room.duel.keepGroup && room.duel.keepGroup[thisBoard]) this.answerKeepGroup(room)
                    if (rematchStarted) this.setState({ sideDeckVisible: false, showDrawOrder: false, deckDrawOrder: null, mainDeckPopupVisible: false, extraDeckPopupVisible: false, graveyardPopupVisible: false, banishedZonePopupVisible: false }, () => this.initialDraw())
                    const myBoard = room[thisBoard]

                    // Once per duel screen: several room updates can arrive before this state changes.
                    if (this.state.initializeNewGame && opponent && !this.joinHandled) {
                        this.joinHandled = true
                        this.onOpponentJoin()
                        const opponentData = await retrieveDeckInfo(host === this.props.user.username ? opponent : host)
                        this.setState({ initializeNewGame: false, opponentData })
                        this.loadRanks()
                        this.initialDraw()
                    }
                    if (myBoard.requestingAccessToHand.popupVisible) {
                        if (!this.state.requestingAccessToHand) {
                            this.setState({ requestingAccessToHand: true })
                            const options = ["Deny", "Approve"]
                            showMenu(
                                {
                                    title: `${opponent === this.props.user.username ? host : opponent} would like to see your hand`,
                                    options: options,
                                    // cancelButtonIndex: 0
                                },
                                index => this.respondToOpponentRequest(options[index])
                            );
                        }

                    } else if (myBoard.requestingAccessToHand.approved) {
                        this.flipOpponentHand()

                        // setTimeout(() => {
                        //     for (let i = 0; i < opponentHandLength; i++) {
                        //         this[`opponentHand${i}`].flip()
                        //     }
                        // }, 2000)
                    }


                } else {
                    firestore.collection("users").doc(this.props.user.username).update({ hostedBy: "", hosting: false })
                    this.props.navigation.navigate("HomePage")
                }
            })
    }
    // Asks for another duel once this one is over (or a Match's next one); the second player to ask
    // starts it. first: who goes first, when that's this player's choice.
    requestRematch = async (first) => {
        try {
            await requestRematch({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username, first })
        } catch (error) {
            Alert.alert(this.state.match && !this.state.match.over ? "Couldn't start the next duel" : "Couldn't ask for a rematch", error.message)
        }
    }
    // ---- a nudge (the server's nudge.js): in the duel menu while the duel waits for the other player ----
    rivalName = () => (this.state.host === this.props.user.username ? this.state.opponent : this.state.host)
    // ---- a duel that is waiting for something that isn't coming (server/shared/unstick.js) ----
    // What the Duel Menu's "Duel Stuck?" would clear now, if anything.
    stuckNow = () => (this.state.duel ? unstickable(this.roomNow(), this.props.user.username, Date.now()) : null)
    unstick = () => {
        const stuck = this.stuckNow()
        if (!stuck) return Alert.alert("Nothing is stuck", "The duel isn't waiting on anything now.")
        const me = this.props.user.username, them = stuck.on && stuck.on !== me ? stuck.on : null
        const name = stuck.name || { link: "a Chain link", window: "the card", choice: "an effect", summon: "the Summon", attack: "the attack", effect: "an effect" }[stuck.what]
        if (stuck.wait > 0) return Alert.alert(`${them || "Your opponent"} may still be deciding`, `The duel is waiting for ${them || "your opponent"}. If nothing has happened in ${Math.ceil(stuck.wait / 1000)} seconds, you can get it going again here.`)
        const says = {
            link: them ? `${them}'s ${name} isn't carried out, and the rest of the Chain resolves.` : `${name} isn't carried out, and the rest of the Chain resolves.`,
            window: them ? `It counts as ${them} not responding to ${name}.` : `It counts as you not responding to ${name}.`,
            choice: them ? `${them}'s choice for ${name} is closed with no answer.` : `The choice for ${name} is closed with no answer.`,
            summon: them ? `It counts as ${them} not responding to the Summon.` : "It counts as you not responding to the Summon.",
            attack: `The attack${stuck.name ? ` of ${stuck.name}` : ""} ends without a battle.`,
            effect: `The note that ${them || "you"} ${them ? "is" : "are"} carrying out ${name} is cleared.`,
        }[stuck.what]
        Alert.alert("Get the duel going again?", `${says} Use this only when the duel is stuck${them ? `: ${them} may still be deciding` : ""}. It's written in the Duel Log for both of you.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Get It Going", style: "destructive", onPress: () => this.askUnstick(stuck.what, stuck.at) },
        ])
    }
    // The request says what was shown, so the server clears that or nothing. The server's clock decides
    // whether the minute is up: if it says not yet (this phone's clock runs ahead), you're told so.
    askUnstick = async (what, of) => {
        const at = Date.now()
        try { await this.updateDuel({ "duel.unstick": { at, what, of: of == null ? null : of } }) } catch (error) { return Alert.alert("Couldn't do that", error.message) }
        await new Promise(r => setTimeout(r, 3000))
        const duel = this.state.duel, still = this.stuckNow()
        if (this.closed || !duel || (duel.unstuck && duel.unstuck.asked === at) || !still || still.what !== what || (still.at == null ? null : still.at) !== (of == null ? null : of)) return
        Alert.alert("Not yet", "The duel hasn't waited a full minute by the server's clock. Try again in a little while.")
    }
    // The server did it (duel.unstuck): both players are told, and this screen may be asked again.
    noteUnstuck = (was, duel) => {
        const u = duel && duel.unstuck
        if (!u || !was || (was.unstuck && was.unstuck.at === u.at)) return
        // A question closed under you may be asked again. (Not the Chain link mark: a link this phone
        // is still carrying out must not start a second time.)
        if (u.what === "choice") this.answeringChoice = null
        const line = [...(duel.log || [])].reverse().find(l => l && l.at === u.at)
        if (u.by === this.props.user.username) this.showNotice("The duel goes on")
        else Alert.alert(`${u.by} got the duel going again`, (line && duelText(line.text)) || "The duel was stuck.")
    }
    // Opening the duel again: what this phone was in the middle of when it was closed is gone (an
    // effect half carried out, a question it asked), and nobody else would clear it.
    pickUpWhereLeft = (room) => {
        const duel = room.duel, me = this.props.user.username
        if (!duel || duel.result || this.runningEffect) return
        const r = duel.resolving, c = duel.pendingChoice, p = duel.pendingActivation
        const fields = {}
        let name = null
        if (r && r.by === me && !r.deciding) { fields["duel.resolving"] = null; name = r.name }
        if (c && c.by === me && c.kind !== "creatureSwap") { fields["duel.pendingChoice"] = null; name = name || c.name }
        const link = p && p.resolving ? [...(p.chain || []), p].find(l => l && l.at === p.resolving) : null
        // Started: the note that you were carrying out this very link is still there (another
        // effect's note, left when you paused under its response window, says nothing about it).
        const started = !!(link && r && r.by === me && !r.deciding && r.link === link.at)
        if (link && link.by === me) {
            this.resolvingLink = link.at
            const still = () => { const q = this.state.duel && this.state.duel.pendingActivation; return !!q && q.resolving === link.at }
            // Not started yet (the Chain got to it while you were away): it's carried out now.
            if (!started) setTimeout(() => { if (!this.closed && still()) this.resolveChainLink(link) }, 800)
            // Started: carrying it out again is yours to decide, since part of it may have been done.
            else {
                const name = link.response || link.name
                Alert.alert(`${name} was interrupted`, "You left the duel while carrying it out. Carry it out from the start, or skip it? Skip it if part of it was done already.", [
                    { text: "Skip It", style: "destructive", onPress: () => this.askUnstick("link", link.at) },
                    { text: "Carry It Out", onPress: () => (still() ? this.resolveChainLink(link) : Alert.alert(name, "It was skipped meanwhile.")) },
                ])
            }
        }
        if (!name) return
        // After this screen's first state is in (the write needs the room it's in).
        setTimeout(() => { if (!this.closed) this.updateDuel({ ...fields, "duel.event": { by: me, kind: "interrupted", name } }).catch(() => { }) }, 600)
        if (!link || link.by !== me || !started) Alert.alert(`${name} was interrupted`, "You left the duel while carrying it out. It may be only partly done; what it cost stays paid.")
    }
    canNudge = () => {
        const { duel, match, rematch } = this.state
        return !!duel && !duel.result && waitingFor({ duel, match, rematch }, this.rivalName())
    }
    nudge = async () => {
        const rival = this.rivalName()
        try {
            const { sent } = await nudgeOpponent({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username })
            if (sent) this.showNotice(`You nudged ${rival}`)
            else Alert.alert(`${rival} doesn't get notifications`, "They haven't turned them on, so they'll only see your nudge if they have the duel open now.")
        } catch (error) {
            Alert.alert("Couldn't send a nudge", error.message)
        }
    }
    // Theirs, with the duel open here: no banner appears while the app is open.
    noteNudge = (was) => {
        const { duel } = this.state
        const at = (d) => (d && d.nudges && d.nudges[this.rivalName()]) || 0
        if (!was || !duel || was.startedAt !== duel.startedAt || at(duel) <= at(was)) return
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        this.showNotice(`${this.rivalName()} nudged you`)
    }
    // ---- offering a draw (the server's drawOffer.js) ----
    requestDraw = async (action) => {
        if (action === "answer") return this.setState({ drawPutOff: null })
        if (this.sendingDraw) return
        this.sendingDraw = true
        try {
            await requestDraw({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username, action })
        } catch (error) {
            Alert.alert({ offer: "Couldn't offer a draw", withdraw: "Couldn't take back the offer" }[action] || "Couldn't answer the draw offer", error.message)
        } finally { this.sendingDraw = false }
    }
    // Your opponent's offer, or null. It doesn't hold the duel up: "View the Board" puts it off, and
    // you can play on before you answer it.
    drawOfferForMe = () => {
        const { duel } = this.state
        return duel && !duel.result && duel.drawOffer && duel.drawOffer.by !== this.props.user.username ? duel.drawOffer : null
    }
    putOffDraw = () => {
        this.setState({ drawPutOff: this.drawOfferForMe().at })
        this.showNotice("Tap Draw Offer in the turn box to answer")
    }
    noteDrawRefused = (was) => {
        const refused = this.state.duel && this.state.duel.drawRefused
        if (!refused || !was || was.startedAt !== this.state.duel.startedAt || refused.by !== this.props.user.username || (was.drawRefused && was.drawRefused.at === refused.at)) return
        this.showNotice("Your draw offer was declined")
    }
    // The server keeps the Deck and Extra Deck and deals the opening hand, once per duel: reopening
    // the duel screen gets the same Deck back instead of a new one (server/src/duelDecks.js).
    initialDraw = async () => {
        GameLogic.shared.addUser(this.props.user.username)
        // The Deck picked for this duel. props.selectedDeck may have been picked for another one since,
        // so a duel you come back to sends none: the server knows which it was.
        const chosen = this.deckName || this.props.navigation.getParam("deck", "")
        try {
            const started = await this.deckOp("start", chosen ? { deck: chosen } : {}).catch((error) => {
                if (chosen || !this.props.selectedDeck) throw error
                return this.deckOp("start", { deck: this.props.selectedDeck })
            })
            this.deckName = (started && started.deck) || chosen
            this.setState({ selectedDeck: this.deckName, sideCount: (started && started.side) || 0 })
        } catch (error) {
            return Alert.alert("Couldn't get your Deck", error.message)
        }
        this.openingHandDealt = true
        this.maybeAutoDraw()
    }
    // Every Deck request goes through here, one at a time, so answers arrive in order. Each
    // answer holds this player's cards, which replace the copies shown on this phone.
    deckOp = (op, extra = {}) => {
        if (this.currentMove) this.currentMove.touchedDeck = true
        else if (this.lastMove) this.lastMove = { blocked: true }
        const run = async () => {
            // While the Deck popup shows the draw order, every request asks for it, so it stays current.
            const order = this.state.showDrawOrder ? { order: "draw" } : {}
            const result = await duelDeck({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username, op, ...order, ...extra })
            this.showDeck(result)
            return result
        }
        this.deckQueue = (this.deckQueue || Promise.resolve()).catch(() => { }).then(run)
        return this.deckQueue
    }
    showDeck = (result) => this.setState(s => ({
        mainDeck: result.mainDeck || [], extraDeck: result.extraDeck || [],
        ...(result.drawOrder ? { deckDrawOrder: result.drawOrder } : {}),
        // The hand and graveyard as the server now has them, so a move made before the room
        // update arrives doesn't write back a hand without the card just drawn.
        ...(s.thisBoard && s[s.thisBoard] && result.hand ? { [s.thisBoard]: { ...s[s.thisBoard], hand: result.hand, graveyard: result.graveyard } } : {}),
    }))
    // A move the server works out (server/src/engine/reduce.js) when it says so (room.engine);
    // otherwise, or once it's turned off, oldWay writes the result from here as before.
    act = async (action, oldWay) => {
        const { duel, engine } = this.state
        if (!duel || !(engine || []).includes(action.type)) return oldWay()
        this.noteWrite(["duel"])
        const send = () => duelAction({ host: this.state.hostedBy, username: this.props.user.username, action: { ...action, turn: duel.turn, phase: duel.phase } })
        try {
            if (action.type !== "draw") return await send()
            // In turn with the other Deck requests: each answer replaces the cards shown.
            const run = async () => { const result = await send(); if (result && result.mainDeck) this.showDeck(result); return result }
            this.deckQueue = (this.deckQueue || Promise.resolve()).catch(() => { }).then(run)
            return await this.deckQueue
        } catch (error) {
            if (error.code === "engine-off") return oldWay()
            // Tapped twice, or already done: the room's next update shows where the duel is.
            if (error.code === "moved-on" || error.code === "already-drawn") return null
            throw error
        }
    }
    putInDeck = (pile, card) => this.deckOp("put", { pile, card }).catch(error => Alert.alert("Couldn't put the card back", error.message))
    // ---- turns and phases (the server keeps the duel in room.duel) ----
    updateDuel = (fields) => {
        this.noteWrite(Object.keys(fields).map(k => k.split(".")[0]))
        return firestore.collection("rooms").doc(this.state.hostedBy).update(fields)
    }
    // ---- taking back the last move (shake the phone) ----
    // A move's writes are part of it; any other write (a phase, an attack, a draw, LP) ends the
    // chance to take the last move back. "boards" are the top-level room fields written.
    noteWrite = (boards) => {
        if (!this.currentMove) { if (this.lastMove) this.lastMove = { blocked: true }; return }
        this.currentMove.wrote = true
        if (boards.includes(this.state.thatBoard)) this.currentMove.touchedTheirs = true
    }
    asMove = async (run) => {
        if (this.currentMove) return run()
        const { thisBoard, thatBoard, duel } = this.state
        // Full copies: moves change the board objects in place.
        const copy = (board) => JSON.parse(JSON.stringify(board || {}))
        const move = { mine: copy(this.state[thisBoard]), theirs: copy(this.state[thatBoard]), moment: duelMoment(duel), normalSummon: duel ? duel.normalSummon : undefined, wrote: false }
        this.currentMove = move
        try {
            return await run()
        } finally {
            this.currentMove = null
            if (move.wrote) this.lastMove = move
        }
    }
    undoLastMove = async () => {
        if (this.reviewing()) return
        const move = this.lastMove
        const { thisBoard, thatBoard, duel } = this.state
        if (!thisBoard || !duel || this.currentMove || this.undoing) return
        const refuse = (why) => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); this.showNotice(why) }
        if (!move) return refuse("Nothing to undo")
        if (move.blocked) return refuse("Can't undo: you've done something since your last move")
        if (move.touchedDeck) return refuse("Can't undo: that move used your Deck")
        if (move.touchedTheirs) return refuse("Can't undo: that move changed your opponent's cards")
        if (duelMoment(duel) !== move.moment) return refuse("Can't undo: the duel has moved on")
        if (zonesOf(this.state[thatBoard]) !== zonesOf(move.theirs)) return refuse("Can't undo: your opponent has made a move since")
        this.lastMove = null
        this.undoing = true
        try {
            const fields = { "duel.event": { by: this.props.user.username, kind: "undo" } }
            if (JSON.stringify(duel.normalSummon) !== JSON.stringify(move.normalSummon)) fields["duel.normalSummon"] = move.normalSummon || null
            await this.writeBoards(move.mine, this.state[thatBoard], { mine: this.state[thisBoard], theirs: this.state[thatBoard] }, fields)
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
            this.showNotice("Last move undone")
        } catch (error) {
            Alert.alert("Couldn't undo", error.message)
        } finally {
            this.undoing = false
        }
    }
    // A short message over the field, gone after a moment.
    showNotice = (text) => {
        clearTimeout(this.noticeTimer)
        this.setState({ notice: text })
        this.noticeTimer = setTimeout(() => this.setState({ notice: null }), 2200)
    }
    // ---- current ATK and DEF (server/shared/stats.js) ----
    roomNow = () => {
        const { host, opponent, hostBoard, guestBoard, duel, linkZones } = this.state
        return { host, opponent, hostBoard, guestBoard, duel, linkZones }
    }
    // The monster in that zone with its current ATK/DEF (printed ones kept as baseAtk/baseDef).
    statCard = (board, index) => withCurrentStats(this.roomNow(), board, index)
    // A board copy whose monsters carry their current ATK/DEF, for the battle dialog.
    withStats = (board) => {
        const b = this.state[board]
        return b ? { ...b, m1: b.m1.map((c, i) => (i >= 1 && i <= 5 ? this.statCard(board, i) : c)) } : b
    }
    statsAt = (board, index) => (this.state[board] && this.state[board].m1[index] && this.state[board].m1[index].exists ? currentStats(this.roomNow(), board, index) : null)
    // An Equip Spell just went face-up in a Spell & Trap Zone: choose what it equips to.
    beginEquip = (stIndex) => {
        const card = this.state[this.state.thisBoard].st[stIndex]
        if (card && card.exists && !card.set && /Activate this card by choosing ATK or DEF/i.test(card.desc || "")) {
            this.askChoice(card.name, "The equipped monster gains 700:", ["ATK", "DEF"]).then(i => this.setState({ equipPick: { stIndex, card, statChoice: i === 1 ? "def" : "atk" } }))
            return
        }
        if (card && card.exists && !card.set) this.setState({ equipPick: { stIndex, card } })
    }
    // ---- ATK/DEF changes until the end of the turn (Rush Recklessly, Curse of Aging, a monster's own effect) ----
    // Starts once a card with such an effect is used: a Spell or Trap activated, or "Use Effect" on a card.
    beginBoost = (card, zoneLocation) => {
        const boosts = parseTemporaryBoosts(card)
        if (!boosts.length) return
        const go = (boost) => {
            const { thisBoard } = this.state
            if (boost.pick === "self") {
                if (!zoneLocation || zoneLocation[0] !== "m1") return
                return this.applyBoost(card, boost, [{ board: thisBoard, index: zoneLocation[1] }])
            }
            if (boost.pick === "one") return this.setState({ boostPick: { card, boost } })
            const targets = boostTargets(this.roomNow(), thisBoard, boost, card)
            if (!targets.length) return Alert.alert(card.name, "No face-up monster on the field is affected.")
            const names = targets.map(t => this.state[t.board].m1[t.index].name).join(", ")
            Alert.alert(card.name, `${names}: ${describeBoost(boost)}. Apply it?`, [
                { text: "Not now", style: "cancel" },
                { text: "Apply", onPress: () => this.applyBoost(card, boost, targets) },
            ])
        }
        if (boosts.length === 1) return go(boosts[0])
        const options = ["Cancel", ...boosts.map(describeBoost)]
        showMenu({ title: `Which effect of ${card.name}?`, options, cancelButtonIndex: 0 }, index => { if (index > 0) go(boosts[index - 1]) })
    }
    finishBoostPick = (side, index) => {
        const { boostPick, thisBoard, thatBoard } = this.state
        this.setState({ boostPick: null })
        if (boostPick) this.applyBoost(boostPick.card, boostPick.boost, [{ board: side === "mine" ? thisBoard : thatBoard, index }])
    }
    applyBoost = async (card, boost, targets) => {
        const { duel } = this.state
        const me = this.props.user.username
        const live = targets.map(t => ({ ...t, monster: this.state[t.board].m1[t.index] })).filter(t => t.monster && t.monster.exists)
        if (!live.length) return
        const entries = live.map(t => ({ name: card.name, board: t.board, index: t.index, id: t.monster.id, atk: boost.atk, def: boost.def, until: boost.until, by: me }))
        try {
            await this.updateDuel({
                "duel.boosts": [...((duel && duel.boosts) || []), ...entries],
                "duel.event": { by: me, kind: "boost", name: card.name, targets: live.map(t => t.monster.name), atk: boost.atk, def: boost.def, until: boost.until },
            })
        } catch (error) {
            Alert.alert(`Couldn't use ${card.name}`, error.message)
        }
    }
    // ---- card effects carried out step by step (server/shared/card-actions.js) ----
    // A card's effect is used: on activation, on flipping it face-up, or "Use Effect". Effects the
    // app can carry out are offered; otherwise a change to ATK/DEF until the end of the turn.
    summonsWhatItEquips = (card) => parseActions(card).steps.some(step => step.bond)
    useCardEffect = (card, zoneLocation) => {
        // A Set Inferno Reckless Summon: checked before it's flipped face-up.
        if (isInferno(card) && card.set) {
            const tooLate = infernoProblem(this.roomNow(), this.state.thisBoard)
            if (tooLate) return Alert.alert(card.name, tooLate)
        }
        if (this.offerActions(card, zoneLocation)) return
        if (zoneLocation && (zoneLocation[0] === "m1" || zoneLocation[0] === "st")) this.beginBoost(card, zoneLocation)
    }
    // Where a card of yours is: { side, zone, index, id, card }, or null.
    selfOf = (card, zoneLocation) => {
        const b = this.state[this.state.thisBoard]
        if (!card || !b) return null
        // "the attacking monster" (Sakuretsu-style Traps read by parseActions): the attack in progress.
        const pa = this.state.duel && this.state.duel.pendingAttack
        const attacker = pa && pa.attackerId != null ? { side: pa.by === this.props.user.username ? "mine" : "theirs", zone: "monsters", index: pa.attackerIndex, id: pa.attackerId, ...(pa.attackerUid ? { uid: pa.attackerUid } : {}) } : null
        const withAttacker = (s) => (attacker ? { ...s, attacker } : s)
        if (zoneLocation && (zoneLocation[0] === "m1" || zoneLocation[0] === "st")) return withAttacker({ side: "mine", zone: zoneLocation[0] === "m1" ? "monsters" : "spelltraps", index: zoneLocation[1], id: card.id, card })
        for (const [zone, key] of [["hand", "hand"], ["graveyard", "graveyard"], ["banished", "banishedZone"]]) {
            const i = (b[key] || []).findIndex(c => c && sameCopy(c, card))
            if (i >= 0) return withAttacker({ side: "mine", zone, index: i, id: card.id, card })
        }
        return null
    }
    offerActions = (card, zoneLocation) => {
        if (this.waitingOnSummon()) return true
        const self = this.selfOf(card, zoneLocation)
        // Only the effects used from where the card is (Cyber Dragon's from the hand, Sangan's
        // from the graveyard, most monsters' on the field).
        // Damage Step effects are offered in the battle's own list (damageStepOptions).
        const effects = self ? effectsUsableFrom(card, self.zone).filter(e => e.trigger !== "damageStep") : []
        if (!effects.length) return false
        const go = (effect) => {
            const limited = this.limitProblem(card, effect, self)
            if (limited) return Alert.alert(card.name, limited)
            const lines = effect.steps.map((step, i) => `${i + 1}. ${describeStep(step)}`).join("\n")
            const note = effect.note ? `\n\nYou do the rest by hand: ${effect.note}.` : ""
            Alert.alert(card.name, `Carry out this effect?\n\n${lines}${note}`, [
                { text: "Not now", style: "cancel" },
                { text: "Carry Out", onPress: () => this.runEffect(card, effect, self) },
            ])
        }
        if (effects.length === 1) go(effects[0])
        else {
            const options = ["Cancel", ...effects.map(e => e.steps.map(describeStep).join(", then "))]
            showMenu({ title: `Which effect of ${card.name}?`, options, cancelButtonIndex: 0 }, i => { if (i > 0) go(effects[i - 1]) })
        }
        return true
    }
    pickCards = (props) => this.prompt(() => new Promise(resolve => this.setState({ actionPick: { ...props, resolve } })), () => this.setState({ actionPick: null })).then(keys => { this.noteTargets(props.options, keys); return keys })
    // The face-up monsters an effect targets, for Spirit Reaper (see runEffect).
    noteTargets = (options, keys) => {
        if (keys && this.effectTargets) this.effectTargets.push(...(options || []).filter(o => o.targeted && keys.includes(o.key) && o.zone === "monsters"))
        // Out of the Blue: told to the server once the effect is over (runEffect).
        if (keys && (options || []).some(o => o.targeted && keys.includes(o.key) && o.zone === "graveyard")) this.aimedAtGrave = true
    }
    finishPick = (keys) => {
        const pick = this.state.actionPick
        this.setState({ actionPick: null })
        if (pick) pick.resolve(keys)
    }
    askPosition = (names) => this.askChoiceNow(`Special Summon ${names}`, "In which position?", ["Attack Position", "Defense Position"], { cancel: false }).then(i => (i == null ? null : i === 1 ? "defense" : "attack"))
    // The position for an Xyz, Synchro or Ritual Summon being made (key: its state). Its picker steps
    // aside for the question (asking). null: it was cancelled meanwhile, or not answered.
    summonPosition = async (key, card) => {
        const summon = this.state[key]
        if (!summon || summon.asking) return null
        await new Promise(done => this.setState({ [key]: { ...summon, asking: true } }, done))
        const position = await this.askPosition(card.name)
        if (!this.state[key]) return null
        if (position == null) this.setState(s => s[key] ? { [key]: { ...s[key], asking: false } } : null)
        return position
    }
    // ---- one pop-up at a time ----
    // Questions and pickers (askChoiceNow, askPosition, pickCards, the confirm... ones) are shown one
    // after the other, in the order they were asked. While any is waiting or open, the response
    // windows (an attack, a Summon, an activation) are held back, and come back once it's answered:
    // on iPhone a window opening over a question throws the question away, and the effect asking it
    // never finishes. A question left for 3 minutes counts as Cancel (onTimeout closes a picker).
    promptStuck = () => !!(this.state.promptOpenSince && Date.now() - this.state.promptOpenSince > PROMPT_STUCK_MS && this.reshowPrompt)
    prompt = (show, onTimeout) => {
        this.setState(st => ({ promptsQueued: (st.promptsQueued || 0) + 1 }))
        const run = async () => {
            // Let a window that was just held back, or the last question, finish closing first.
            const since = Date.now() - Math.max(this.promptClosedAt || 0, this.responseHiddenAt || 0)
            if (since < 500) await new Promise(r => setTimeout(r, 500 - since))
            let timer
            // "Show the waiting question" (the turn box) asks it again: on iOS an alert can be
            // lost without a word (opened while a window was closing), leaving the queue waiting.
            const RESHOW = {}
            const opened = () => {
                this.setState({ promptOpenSince: Date.now() })
                clearTimeout(this.stuckTimer)
                this.stuckTimer = setTimeout(() => this.forceUpdate(), PROMPT_STUCK_MS + 100)
            }
            const attempt = async () => {
                for (;;) {
                    opened()
                    const again = new Promise(r => { this.reshowPrompt = () => r(RESHOW) })
                    const got = await Promise.race([show(), again])
                    if (got !== RESHOW) return got
                }
            }
            try {
                return await Promise.race([attempt(), new Promise(r => { timer = setTimeout(() => { if (onTimeout) onTimeout(); r(null) }, 180000) })])
            } finally {
                clearTimeout(timer)
                clearTimeout(this.stuckTimer)
                this.reshowPrompt = null
                this.setState({ promptOpenSince: null })
                this.promptClosedAt = Date.now()
            }
        }
        const answer = (this.promptLane || Promise.resolve()).then(run, run)
        this.promptLane = answer.catch(() => { })
        return answer.finally(() => this.setState(st => ({ promptsQueued: Math.max(0, (st.promptsQueued || 0) - 1) })))
    }
    // Writes what changed between two versions of the boards, in one update.
    writeBoards = async (mine, theirs, before, extra = {}) => {
        const { thisBoard, thatBoard } = this.state
        // An effect's first save: what changed while it asked its questions stays as it is.
        const gone = this.runningEffect && this.effectUnsaved ? changedMeanwhile({ before: [before.mine, before.theirs], now: [mine, theirs], live: [this.state[thisBoard], this.state[thatBoard]] }) : null
        if (gone) throw Object.assign(new Error(`The field changed while you were choosing (${gone.name}), so the effect wasn't carried out.`), { gone: true })
        this.effectUnsaved = false
        const fields = { ...extra }
        for (const [name, now, was] of [[thisBoard, mine, before.mine], [thatBoard, theirs, before.theirs]]) {
            for (const key of ["m1", "st", "hand", "graveyard", "banishedZone", "lifePoints"]) {
                if (JSON.stringify(now[key]) !== JSON.stringify(was[key])) fields[`${name}.${key}`] = now[key]
            }
        }
        if (Object.keys(fields).length) await this.updateDuel(fields)
    }
    // Moves one of your Deck, graveyard or banished cards (examineCard's tap menu).
    movePileCard = async (card, where, choice) => {
        const { thisBoard, thatBoard } = this.state
        if (where.zone === "mainDeck") {
            try {
                const taken = await this.deckOp("take", { pile: "mainDeck", id: card.id, uid: card.uid })
                if (!taken || !taken.card) return
                const before = { mine: this.state[thisBoard], theirs: this.state[thatBoard] }
                const plain = { ...taken.card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 }
                const key = choice === "Banish" ? "banishedZone" : choice === "Send to Graveyard" ? "graveyard" : "hand"
                await this.writeBoards({ ...before.mine, [key]: [...(before.mine[key] || []), plain] }, before.theirs, before)
            } catch (error) {
                Alert.alert(`Couldn't move ${card.name}`, error.message)
            }
            return
        }
        const before = { mine: this.state[thisBoard], theirs: this.state[thatBoard] }
        const key = where.zone === "graveyard" ? "graveyard" : "banishedZone"
        const pile = [...(before.mine[key] || [])]
        const i = pile.findIndex(c => c && sameCopy(c, card))
        if (i < 0) return
        const [moving] = pile.splice(i, 1)
        const mine = { ...before.mine, [key]: pile }
        const plain = { ...moving, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 }
        if (choice === "Banish") mine.banishedZone = [...(mine.banishedZone || []), plain]
        else if (choice === "Send to Graveyard") mine.graveyard = [...(mine.graveyard || []), plain]
        else if (choice === "Add to Hand") mine.hand = [...(mine.hand || []), plain]
        try {
            await this.writeBoards(mine, before.theirs, before)
            if (choice === "Shuffle into Deck" || choice === "Return to Extra Deck") {
                await this.deckOp("put", { pile: choice === "Return to Extra Deck" ? "extraDeck" : "mainDeck", card: plain, position: "shuffle" })
            }
        } catch (error) {
            Alert.alert(`Couldn't move ${card.name}`, error.message)
        }
    }
    // While an effect is being carried out (costs paid, cards picked), duel.resolving says so: the
    // bot waits for it before its next move, so its turn doesn't go on (or end) under your effect.
    runEffect = async (card, effect, self, options = {}) => {
        if (this.runningEffect) return
        const attackStep = attackStepProblem(effect, this.state.duel, this.props.user.username)
        if (attackStep) { Alert.alert(card.name, attackStep); return }
        const at = Date.now()
        this.resolvingAt = at
        this.decidingAt = null
        this.updateDuel({ "duel.resolving": { by: this.props.user.username, name: card.name, at, ...(options.linkAt ? { link: options.linkAt } : {}) } }).catch(() => { })
        try {
            const result = await this.runEffectSteps(card, effect, self, options)
            // Serial Spell: the same effect again, without its costs.
            const serial = this.serialSpell
            this.serialSpell = null
            if (serial) {
                this.runningEffect = false
                await this.runEffectSteps(serial.card, serial.effect, { side: "mine", zone: "graveyard", index: -1, id: serial.card.id, card: serial.card }, { chained: true, paid: [] })
            }
            return result
        } finally {
            this.runningEffect = false
            const bait = this.baitNext
            this.baitNext = null
            if (bait) setTimeout(() => this.carryBait(bait.index, bait.key).catch(e => Alert.alert("Bait Doll", e.message)), 400)
            if (this.resolvingAt === at) {
                this.resolvingAt = null
                this.updateDuel({ "duel.resolving": null }).catch(() => { })
            }
        }
    }

    runEffectSteps = async (card, written, self, { chained = false, link = 1, paid = null } = {}) => {
        // Chain Strike and the like: what this Chain Link number makes of the effect.
        const effect = atLink(written, link)
        if (!chained && (self || {}).zone === "spelltraps" && chainMin(card) > 1) return Alert.alert(card.name, chainProblem(card, null))
        if (this.runningEffect) return
        const me = this.props.user.username
        // Costs paid when it was chained: its conditions were checked then.
        const limited = paid ? null : this.limitProblem(card, effect, self)
        if (limited) return Alert.alert(card.name, limited)
        const hurt = this.tookDamage
        if (self && self.damage == null && hurt && this.state.duel && hurt.turn === this.state.duel.turn) self = { ...self, damage: hurt.amount, battleDamage: hurt.battle }
        // Steps that need the damage you took (Damage Condenser), and there was none this turn.
        if (effect.needsDamage && !(self && self.damage > 0 && (effect.needsDamage !== "battle" || self.battleDamage))) return Alert.alert(card.name, `You haven't taken ${effect.needsDamage === "battle" ? "battle " : ""}damage this turn.`)
        // A "When ..." moment the app doesn't watch for (effect.whenText): the player says it happened.
        if (effect.whenText && !chained) {
            // Words about the board ("if "Harpie Lady" is on the field") are checked; a moment is normally
            // offered by itself (server/shared/moments.js), and used from the card the player says it happened.
            const holds = momentHolds(effect.whenText, { mine: this.state[this.state.thisBoard], theirs: this.state[this.state.thatBoard], card, turn: this.state.duel && this.state.duel.turn, duel: this.state.duel, me })
            if (holds !== true) {
                const said = await this.askChoice(card.name, holds === false ? `This effect is used only ${effect.whenText}, and that isn't so right now.` : `This effect is used only ${effect.whenText}. Did that just happen?`, [holds === false ? "Use It Anyway" : "Yes, use it"])
                if (said !== 0) return
            }
        }
        if (effect.steps.length === 1 && effect.steps[0].do === "special") return this.runSpecial(card, effect, self)
        if (effect.steps.length === 1 && effect.steps[0].do === "handTrap") return this.runHandTrap(card, effect, self)
        if (effect.steps.length === 1 && effect.steps[0].do === "swap") return this.runCreatureSwap(card, effect, self)
        const handBefore = new Set(((this.state[this.state.thisBoard] || {}).hand || []).map(c => c && c.id))
        this.runningEffect = true
        const tributed = []
        const { host, opponent, thisBoard, thatBoard } = this.state
        const them = me === host ? opponent : host
        let mine = this.state[thisBoard]
        let theirs = this.state[thatBoard]
        const done = []
        const replaced = [] // "... was destroyed instead of ..." (server/shared/substitutes.js)
        this.effectTargets = []
        this.aimedAtGrave = false
        // Cancelling before anything but its costs happened gives the costs back (counters, LP,
        // materials, cards from the field or hand), not ones that took cards from the Deck.
        const start = { mine, theirs }
        this.effectUnsaved = true
        let again = null
        let stepsDone = 0
        let wasNegated = false
        let wasSet = false
        const undoable = (st) => st.cost && (["uncounter", "needCounters", "detach", "lp"].includes(st.do) || (st.do === "move" && st.pick && !st.pick.from.some(z => z === "deck" || z === "extraDeck")))
        const stop = (message) => Object.assign(new Error(message || ""), { quiet: !message })
        // The cards the last step chose, for "equal to its ATK" and "for each monster Special
        // Summoned by this effect".
        let lastPicks = (paid || []).map(c => ({ card: c, side: "mine", zone: "graveyard" }))
        // The cards paid as a cost ("the Tributed monster's ATK"), and where this card is once it Special
        // Summons itself (Turret Warrior: "and if you do, it gains ATK").
        let paidPicks = lastPicks
        let summonedSelf = null
        let lastTargetPick = null
        let lastTargets = [] // the cards targeted, for a later step on "that target"
        let lastMoved = 0
        const times = (step) => step.per ? countOf(step.per, { mine, theirs, self: self && self.card, moved: lastMoved }) : 1
        try {
            // Several Tributes (Elemental Burst) are checked together, before any is paid.
            const unpaid = unpaidTribute({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, steps: effect.steps, self, source: card })
            if (unpaid) throw stop(`There's nothing for "${unpaid}".`)
            const noCounters = counterProblem({ mine, theirs, steps: effect.steps, self, turn: this.state.duel && this.state.duel.turn })
            if (noCounters) throw stop(noCounters)
            const noRoom = tokenRoom({ mine, theirs, steps: effect.steps })
            if (noRoom) throw stop(`There's no room to ${noRoom.charAt(0).toLowerCase()}${noRoom.slice(1)}.`)
            // An effect that targets can't be activated without a target, so nothing is paid
            // (Daigusto Phoenix with no face-up WIND monster keeps its material).
            const firstTarget = !chained && effect.steps.find(s => s.pick && s.pick.target)
            // "banished (or sent to the graveyard) this turn" needs the turn filled in (ZS - Vanish Sage).
            const aimed = firstTarget && ["leftNow", "leftByFoe", "bannedNow", "limitNow"].some(k => (firstTarget.pick.filter || {})[k])
                ? withCount(firstTarget, mine, [], 0, null, { theirs, self, turn: this.state.duel && this.state.duel.turn }) : firstTarget
            if (firstTarget && effect.steps.indexOf(firstTarget) > 0 && effect.steps.slice(0, effect.steps.indexOf(firstTarget)).some(s => s.cost)
                && !candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: aimed, self, source: card }).length) {
                throw stop(`There's nothing to target for "${describeStep(firstTarget)}".`)
            }
            // "Target 3 monsters in your Graveyard": not with only 1 or 2 there (Daigusto Emeral, Speed Bird).
            const needed = firstTarget ? targetsNeeded(effect, firstTarget) : 1
            if (needed > 1 && candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: aimed, self, source: card }).length < needed) {
                throw stop(`You need ${needed} targets for "${describeStep(firstTarget)}".`)
            }
            // A Chain link resolving (Book of Moon chained to Sakuretsu Armor) was answered already.
            let asked = chained || !!effect.noResponse
            // Barrel Behind the Door: your effect's damage is yours (times this). Shift: your opponent moves its target.
            const turned = damageTurned(this.state.duel, this.props.user.username) ? 1 : 0 // Nature's Reflection
            let reflect = turned
            let absorb = false // Energy-Absorbing Monolith: your effect's damage is LP for them
            let stopped = null // Trap of Board Eraser, Ring of Defense: your effect's damage is 0
            let retarget = null
            let coinWon = null
            let lastRoll = null
            let declared = null
            const steps = [...effect.steps]
            let raihoAnswered = false
            let faces = null // both faces of two dice (Number 7: Lucky Straight)
            let offered = null // the cards your opponent chose from (theirChoiceOf), without the chosen one
            for (const [stepIndex, asWritten] of steps.entries()) {
                // Guts of Steel, Weights & Zenmaisures: the ones your opponent didn't choose.
                const written = asWritten.pick && asWritten.pick.offeredRest ? { ...asWritten, pick: { ...asWritten.pick, offeredRest: undefined, filter: { ...asWritten.pick.filter, ids: offered ? offered.rest : [] } } } : asWritten
                if (written.ifTotal && !(faces && faces.reduce((a, b) => a + b, 0) === written.ifTotal)) continue
                if (written.ifLowerChosen && !(offered && offered.lower)) continue
                // Time Wizard: only the branch the coin picked (coinRight / coinWrong).
                if ((written.coinRight && coinWon === false) || (written.coinWrong && coinWon !== false)) continue
                // Time Wizard: Dark Sage, only with one in your hand or Deck.
                if (!ownsNow(written, mine, this.state.mainDeck)) { lastMoved = 0; continue }
                // Sacred Serpent's Wake: only with that many kinds of monsters.
                if (written.ifKinds && extraKinds(mine) < written.ifKinds) continue
                // Die results (Dark Master - Zorc): only the part for the face rolled.
                if (written.ifRoll && !written.ifRoll.includes(lastRoll)) continue
                // Sylvan Charity: by what is in your hand now.
                if (written.ifHandHas && !(mine.hand || []).some(c => c && matchesFilter(c, written.ifHandHas))) continue
                if (written.ifHandLacks && (mine.hand || []).some(c => c && matchesFilter(c, written.ifHandLacks))) continue
                // Sargasso Lighthouse in that player's graveyard: no damage from this.
                if (written.unlessGrave && ((written.who === "me" ? mine : theirs).graveyard || []).some(c => c && c.name === written.unlessGrave)) continue
                if ((written.ifControl || written.ifMoved) && !controlsNow(written, mine, lastMoved)) { lastMoved = 0; continue }
                if (written.saidRoll != null && written.saidRoll !== [].concat(declared).includes(lastRoll)) continue
                // The Big Saturn: "you take no damage this turn" holds for damage from your own effect too.
                const calm = written.do === "lp" && written.ownDamage && this.state.duel
                if (calm && (takesNoDamage(calm, me) || (calm.locks || []).some(l => l && ["noDamage", "noEffectDamage"].includes(l.kind) && l.turn === calm.turn && l.by === me))) { done.push("You take no damage this turn"); continue }
                // "up to the number of HERO monsters you control": counted now.
                let step = withCount(written, mine, (written.paid || (written.pick && written.pick.paid)) && paidPicks.length ? paidPicks : lastPicks, lastMoved, declared, { theirs, self: summonedSelf || self, turn: this.state.duel && this.state.duel.turn, myTurn: !this.state.duel || !this.state.duel.turnPlayer || this.state.duel.turnPlayer === me })
                stepsDone = stepIndex
                // Sylvan Blessing: "on either the top or bottom of the Deck".
                if (step.askEnd && step.do === "move" && !movedNone(step)) step = { ...step, ...((await this.askChoice(card.name, "Place it on the top or the bottom of your Deck?", ["Top", "Bottom"])) === 0 ? { top: true } : { bottom: true }) }
                // "that many" when nothing was moved before (Brionac with no discards): nothing to do.
                if (movedNone(step)) { lastMoved = 0; continue }
                // Used while Set (it answers a Summon): it's activated now, so it's turned face-up.
                const up = step.cost ? null : turnedUp(mine.st, self)
                if (up) {
                    const after = { ...mine, st: up }
                    await this.writeBoards(after, theirs, { mine, theirs })
                    mine = after
                    wasSet = true
                    card = { ...card, set: false }
                    self = { ...self, card: { ...(self.card || card), set: false } }
                }
                // Costs paid: the other player may now negate it (Solemn Judgment, Magic Jammer...).
                if (!asked && !step.cost && step.do !== "lasting") {
                    asked = true
                    // Trap Reclamation, Spell Reclamation, Serial Spell: chained to your own card.
                    if (await this.chainOwn(card, effect, self)) { mine = this.state[thisBoard]; theirs = this.state[thatBoard]; start.mine = mine; start.theirs = theirs }
                    const answer = await this.askActivation(card, self, null, !!effect.monstersOnlyRespond || monstersOnlyAnswer(card), summonsByEffect(effect), shutTargets(effect, self && self.card) ? lastPicks.map(p => copyKey(p.card)) : null, attackStaysFree(card, effect))
                    if (answer.negated) throw Object.assign(new Error(""), { quiet: true, negated: answer })
                    reflect = Number(answer.reflect) || turned
                    absorb = answer.reflect === "absorb"
                    stopped = answer.reflect === "guard" || answer.reflect === "void" ? answer.reflect : null
                    // Fake Trap: their Trap Cards aren't destroyed.
                    if (answer.reflect === "fake") {
                        for (let k = stepIndex; k < steps.length; k++) if (steps[k].destroy) steps[k] = { ...steps[k], sparesTraps: true }
                        if (step.destroy) step = { ...step, sparesTraps: true }
                    }
                    // White Hole: Dark Hole destroys only your monsters.
                    if (answer.reflect === "spare" && step.pick) step = { ...step, pick: { ...step.pick, side: "mine" }, say: "Destroy all monsters you control" }
                    retarget = answer.retarget || null
                    // They answered: go on from the boards as their answer left them (its card in the
                    // graveyard, what it cost), not as they were before. The costs stay paid from here.
                    if (answer.by) {
                        mine = this.state[thisBoard]
                        theirs = this.state[thatBoard]
                        start.mine = mine
                        start.theirs = theirs
                    }
                    // Dragonic Knight: the card it targeted is gone, so it destroys nothing.
                    if (retarget && retarget.where === "gone") {
                        retarget = null
                        const k = steps.findIndex((s, i) => i >= stepIndex && !s.cost && s.destroy && s.pick)
                        if (k === stepIndex) { done.push(`${answer.name || "Dragonic Knight"} took its target away`); lastMoved = 0; lastPicks = []; continue }
                        if (k > stepIndex) steps.splice(k, 1)
                    }
                    // Mystical Refpanel: the Spell is applied to the other player.
                    if (retarget && retarget.where === "player") {
                        retarget = null
                        for (let k = stepIndex; k < steps.length; k++) steps[k] = forOtherPlayer(steps[k])
                        step = forOtherPlayer(step)
                    }
                    // Artifact Durendal: this effect becomes another one.
                    if (retarget && BECAME[retarget.where]) {
                        step = BECAME[retarget.where]
                        retarget = null
                        steps.splice(stepIndex, steps.length, step)
                    }
                }
                // General Raiho of the Ice Barrier: discard 1 card, or your monster's effect is negated.
                if (!raihoAnswered && !step.cost && step.do !== "lasting") {
                    raihoAnswered = true
                    const raiho = raihoOver(card, self, theirs)
                    if (raiho) {
                        const held = candidates({ mine, theirs, step: RAIHO_DISCARD, self, source: card })
                        const pays = held.length > 0 && (await this.askChoice(raiho.name, `Discard 1 card, or ${card.name}'s effect is negated.`, ["Discard 1 Card", "Let It Be Negated"])) === 0
                        const keys = pays ? await this.pickCards({ title: raiho.name, question: "Discard which card?", options: held, n: 1, upTo: false }) : null
                        if (!keys) throw Object.assign(new Error(""), { quiet: true, negated: { by: them, name: raiho.name } })
                        const r = applyStep({ mine, theirs, step: RAIHO_DISCARD, picks: held.filter(o => keys.includes(o.key)), me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                        await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                        mine = r.mine; theirs = r.theirs
                        done.push(`Discard 1 card (${raiho.name})`)
                    }
                }
                // Gishki Diviner, Archfiend's Oath, Alsei, Mind Crush: declare a card name; the server
                // looks at the top of your Deck or your opponent's hand (server/src/special-effects.js).
                if (step.do === "declareName") {
                    const them = this.props.user.username === this.state.host ? this.state.opponent : this.state.host
                    let declaredName
                    if (step.where === "top") {
                        // Only a card still in your Deck can be the top card: its names, A to Z.
                        const got = await this.deckOp("get")
                        const counts = new Map()
                        for (const c of (got && got.mainDeck) || []) if (c && c.name) counts.set(c.name, (counts.get(c.name) || 0) + 1)
                        const names = [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count }))
                        if (!names.length) throw stop("Your Deck is empty.")
                        declaredName = await this.askName({ title: card.name, question: "Declare a card name. If the top card of your Deck has it, you add it to your hand.", names })
                    } else {
                        declaredName = await this.askName({ title: card.name, question: step.otherwise === "banish" ? `Declare a card name. If ${them} has it in their hand, 1 copy is banished; if not, 1 random card of yours is.` : `Declare a card name. If ${them} has it in their hand, they discard every copy${step.otherwise === "nothing" ? "" : "; if not, you discard 1 card at random"}.`, search: this.searchNames })
                    }
                    if (!declaredName) throw stop("No card name was declared.")
                    const seen = (b) => JSON.stringify([(b.hand || []).length, (b.graveyard || []).length, b.deckCount])
                    const before = [seen(mine), seen(theirs)].join("|")
                    await this.deckOp("special", { name: card.name, id: card.id, declared: declaredName })
                    await this.waitForRoom(st => [seen(st[st.thisBoard]), seen(st[st.thatBoard])].join("|") !== before, 2500)
                    mine = this.state[this.state.thisBoard]
                    theirs = this.state[this.state.thatBoard]
                    done.push(`declare "${declaredName}"`)
                    continue
                }
                // Tribe-Infecting Virus: "declare 1 Type of monster": one of the face-up monsters' on the field.
                // Sixth Sense: "Declare 2 numbers from 1 to 6"; BIG Win!?: a Level.
                if (step.do === "declare" && step.what === "number") {
                    const said = []
                    while (said.length < (step.times || 1)) {
                        const left = Array.from({ length: step.max }, (_, k) => k + 1).filter(k => !said.includes(k))
                        const i = await this.askChoice(card.name, said.length ? `You declared ${said[0]}. Declare another number:` : "Declare a number:", left.map(String))
                        if (i == null) throw stop("No number was declared.")
                        said.push(left[i])
                    }
                    declared = said
                    done.push(`declare ${said.join(" and ")}`)
                    continue
                }
                if (step.do === "declare" && step.what === "kind") {
                    const kinds = ["Monster", "Spell", "Trap"]
                    const i = await this.askChoice(card.name, "Declare 1 type of card:", kinds)
                    if (i == null) throw stop("No type was declared.")
                    declared = kinds[i].toLowerCase()
                    done.push(`declare ${kinds[i]}`)
                    continue
                }
                // Prohibition: any card name, kept on the card (top-rules.js topLockProblems).
                if (step.do === "declareAny" && step.times) {
                    // Ma'at: "You can declare 3 card names".
                    const names = []
                    for (let k = 0; k < step.times; k++) {
                        const name = await this.askName({ title: card.name, question: `Declare card name ${k + 1} of ${step.times}.`, search: this.searchNames })
                        if (!name) throw stop("No card name was declared.")
                        names.push(name)
                    }
                    declared = names
                    done.push(`declare ${names.map(n => `"${n}"`).join(", ")}`)
                    continue
                }
                if (step.do === "declareAny") {
                    const name = await this.askName({ title: card.name, question: "Declare a card name. Cards with that name can't be used while this card is face-up.", search: this.searchNames })
                    if (!name) throw stop("No card name was declared.")
                    const r = applyStep({ mine, theirs, step: { do: "keepDeclared", what: "name", value: name }, picks: [], me, opponent: them, self: summonedSelf || self })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine; theirs = r.theirs
                    declared = name
                    done.push(`declare "${name}"`)
                    continue
                }
                // Wall of Revealing Light: "Activate by paying any multiple of 1000 Life Points" (card.paidLp).
                if (step.do === "payMultiple") {
                    const lp = Number(mine.lifePoints) || 0
                    // Attack of the Cornered Rat: no more than the ATK of the opponent's battling monster.
                    const foe = step.mostAtk && self && self.battled && self.battled.side === "theirs" ? this.statCard(this.state.thatBoard, self.battled.index) : null
                    const foeAtk = Number(foe && foe.atk) || 0
                    const amounts = Array.from({ length: Math.floor(Math.min(lp - 1, step.most || lp, step.mostAtk ? foeAtk : lp) / step.unit) }, (_, i) => (i + 1) * step.unit)
                    if (!amounts.length) throw stop(step.mostAtk && foeAtk < step.unit ? "Your opponent's monster has too little ATK for that." : `You need more than ${step.unit} LP.`)
                    const i = await this.askChoice(card.name, "Pay how many Life Points?", amounts.map(n => `${n} LP`))
                    if (i == null) throw stop(null)
                    const marked = applyStep({ mine: notePaid({ ...mine, lifePoints: lp - amounts[i] }, amounts[i], this.state.duel && this.state.duel.turn), theirs, step: { do: "mark", self: true, set: { paidLp: amounts[i] } }, picks: [], me, opponent: them, self })
                    await this.writeBoards(marked.mine, marked.theirs, { mine, theirs })
                    mine = marked.mine; theirs = marked.theirs
                    done.push(`Pay ${amounts[i]} LP`)
                    continue
                }
                // Cold Wave: neither player can play or Set Spells or Traps, this turn and the next.
                if (step.do === "lockBoth") {
                    const duelNow = this.state.duel
                    // Bujincident: "Until your 2nd End Phase after activation", for each player.
                    if (duelNow && step.throughEnd) {
                        await this.updateDuel({ "duel.locks": [...(duelNow.locks || []).filter(l => l && l.turn >= duelNow.turn), ...locksThroughEnd(duelNow, step, { me, them, source: card.name })] })
                        done.push(describeStep(step))
                        continue
                    }
                    if (duelNow) await this.updateDuel({ "duel.locks": [...(duelNow.locks || []).filter(l => l && l.turn >= duelNow.turn), ...step.turns.map(n => ({ by: me, both: true, turn: duelNow.turn + n, kind: step.kind, source: card.name, ...(step.extra || {}), ...(step.extra && step.extra.level === "ofLast" ? { level: levelOf((lastPicks[0] || {}).card || {}), from: duelNow.turn } : {}) }))] })
                    done.push(describeStep(step))
                    continue
                }
                // Ground Collapse, Ghostrick Socuteboss: zones that can't be used (server/shared/blocked-zones.js).
                if (step.do === "blockZones") {
                    const boardNames = { mine: this.state.thisBoard, theirs: this.state.thatBoard }
                    let zones = []
                    if (step.of === "last") zones = lastPicks.slice(0, 1).map(p => ({ side: p.side, board: boardNames[p.side], row: p.zone === "spelltraps" ? "st" : "m1", index: p.index }))
                    else for (let k = 0; k < step.n; k++) {
                        const open = blockable(step, { mine, theirs, boardNames }).filter(z => !zones.some(o => o.board === z.board && o.row === z.row && o.index === z.index))
                        if (!open.length) break
                        const i = await this.askChoice(card.name, `Choose a zone that can't be used${step.n > 1 ? ` (${k + 1} of ${step.n})` : ""}:`, open.map(zoneWords))
                        if (i === null || i < 0) throw stop(null)
                        zones.push(open[i])
                    }
                    if (!zones.length) throw stop("There is no free zone to choose.")
                    const until = step.until === "banished" ? { kind: "banished", id: lastPicks[0] && lastPicks[0].card.id } : step.until === "named" ? { kind: "named", name: step.named, user: me } : { kind: "source" }
                    const duelNow = this.state.duel || {}
                    await this.updateDuel({ "duel.blocked": [...(duelNow.blocked || []), ...zones.map(({ board, row, index }) => ({ board, row, index, source: { id: card.id, name: card.name }, until }))] })
                    done.push(zones.length > 2 ? `${zones.length} ${zones[0].side === "mine" ? "of your" : "of your opponent's"} zones (${zones.map(z => z.index).join(", ")}) can't be used` : `${zones.map(zoneWords).join(" and ")} can't be used`)
                    continue
                }
                // Senet Switch, Alien Infiltrator: to the zone on its left or right.
                if (step.do === "shiftZone") {
                    const options = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step, self, source: card }).filter(o => neighbours(mine, o.index).length)
                    if (!options.length) throw stop("There is no free zone beside it.")
                    const keys = options.length === 1 ? [options[0].key] : await this.pickCards({ title: card.name, question: "Move which monster?", options, n: 1, upTo: false })
                    const chosen = keys && options.find(o => keys.includes(o.key))
                    if (!chosen) throw stop(null)
                    const to = neighbours(mine, chosen.index)
                    const i = to.length === 1 ? 0 : await this.askChoice(card.name, `Move ${chosen.card.set ? "it" : chosen.card.name} to:`, to.map(z => `Monster Zone ${z}`))
                    if (i === null || i < 0) throw stop(null)
                    const r = applyStep({ mine, theirs, step: { ...step, zone: to[i] }, picks: [chosen], me, opponent: them, self, boardNames: { mine: this.state.thisBoard, theirs: this.state.thatBoard } })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine; theirs = r.theirs
                    done.push(`Move ${chosen.card.set ? "a monster" : chosen.card.name} to Monster Zone ${to[i]}`)
                    continue
                }
                // The "A" Cells, Ghost Fog: counters placed one at a time where you choose.
                if (step.do === "distribute") {
                    const from = lastPicks[0] && lastPicks[0].card, left = ((self && self.card) || card).left
                    const count = step.n === "levelOfLast" ? levelOf(from || {}) : step.n === "onSelf" ? Number(left && left.counters) || 0 : step.n === "lastPicked" ? lastPicks.length : step.n
                    const placed = []
                    for (let k = 0; k < count; k++) {
                        const options = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step, self, source: card })
                        if (!options.length) break
                        const keys = options.length === 1 ? [options[0].key] : await this.pickCards({ title: card.name, question: `Place counter ${k + 1} of ${count} on:`, options, n: 1, upTo: false })
                        const at = keys && options.find(o => keys.includes(o.key))
                        if (!at) break
                        const r = applyStep({ mine, theirs, step: { do: "counter", n: 1, ...(step.kind ? { kind: step.kind } : {}), pick: step.pick }, picks: [at], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                        await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                        mine = r.mine; theirs = r.theirs
                        placed.push(at.card.name)
                    }
                    done.push(placed.length ? `Place counters: ${[...new Set(placed)].map(n => `${placed.filter(x => x === n).length} on ${n}`).join(", ")}` : "No monster to place counters on")
                    continue
                }
                // Dark Spirit of the Silent: another of your opponent's monsters attacks instead.
                if (step.do === "swapAttacker") {
                    const pa = this.roomNow().duel && this.roomNow().duel.pendingAttack
                    if (!pa || pa.by === me) throw stop("There's no attack to change right now.")
                    const options = candidates({ mine, theirs, step, self, source: card }).filter(o => o.index !== pa.attackerIndex)
                    if (!options.length) throw stop("Your opponent has no other face-up monster.")
                    const keys = options.length === 1 ? [options[0].key] : await this.pickCards({ title: card.name, question: "Which monster attacks instead?", options, n: 1, upTo: false })
                    const by = keys && options.find(o => keys.includes(o.key))
                    if (!by) throw stop(null)
                    const m1 = [...theirs.m1]
                    m1[by.index] = { ...by.card, defensePosition: false }
                    await this.updateDuel({ [`${this.state.thatBoard}.m1`]: m1, "duel.pendingAttack": { ...pa, attackerIndex: by.index, attackerId: by.card.id, attackerName: by.card.name, attackerAtk: by.card.atk, instead: true } })
                    theirs = { ...theirs, m1 }
                    done.push(`${by.card.name} attacks instead`)
                    continue
                }
                // Mutant Mindmaster: your opponent's monster attacks another of theirs instead (lendForAttack).
                if (step.do === "tradeAttack" && step.how === "lend") {
                    const pa = this.roomNow().duel && this.roomNow().duel.pendingAttack
                    if (!pa || pa.by !== me) throw stop("There's no attack to change right now.")
                    const choose = async (from, question) => {
                        const keys = from.length === 1 ? [from[0].key] : await this.pickCards({ title: card.name, question, options: from, n: 1, upTo: false })
                        return keys && from.find(o => keys.includes(o.key))
                    }
                    const options = candidates({ mine, theirs, step, self, source: card })
                    if (!options.length) throw stop("Your opponent has no face-up Attack Position monster.")
                    const picked = await choose(options, "Take control of which monster? It attacks instead.")
                    if (!picked) throw stop(null)
                    const others = candidates({ mine, theirs, step: { ...step, pick: { ...step.pick, filter: { kind: "monster" } } }, self, source: card }).filter(o => o.index !== picked.index)
                    if (!others.length) throw stop(`There's no other monster for ${picked.card.name} to attack.`)
                    const next = await choose(others, `Which monster does ${picked.card.name} attack?`)
                    if (!next) throw stop(null)
                    const now = lendForAttack({ mine, theirs, pending: pa, picked, next, turn: this.state.duel.turn, me, opponent: them })
                    if (now.problem) throw stop(now.problem)
                    await this.updateDuel({ [`${this.state.thisBoard}.m1`]: now.mine.m1, [`${this.state.thatBoard}.m1`]: now.theirs.m1, "duel.pendingAttack": now.pending })
                    mine = now.mine; theirs = now.theirs
                    done.push(`Take control of ${picked.card.name}, which attacks ${now.pending.targetName} instead`)
                    continue
                }
                // Super Junior Confrontation: two other monsters battle instead.
                if (step.do === "juniors") {
                    const pa = this.roomNow().duel && this.roomNow().duel.pendingAttack
                    const now = juniorBattle({ mine, theirs, pending: pa && pa.by !== me ? pa : null, stat: (side, i) => this.statCard(side === "mine" ? this.state.thisBoard : this.state.thatBoard, i) })
                    if (now.problem) throw stop(now.problem)
                    await this.updateDuel({ "duel.pendingAttack": now.pending })
                    done.push(`${now.pending.attackerName} attacks ${now.pending.targetName} instead`)
                    continue
                }
                // Last Counter: the attack is negated, and another "Battlin' Boxer" battles that monster at once.
                if (step.do === "lastCounter") {
                    const now = lastCounterAt({ mine, theirs, pending: (this.roomNow().duel || {}).pendingAttack, me })
                    if (now.problem) throw stop(now.problem)
                    const slot = (b, i) => (b.m1[i] && b.m1[i].card ? b.m1[i].card : b.m1[i])
                    const names = { mine: thisBoard, theirs: thatBoard }, fallen = slot(mine, now.own), foe = slot(theirs, now.foe)
                    const options = now.options.map(index => ({ key: `mine:monsters:${index}`, card: slot(mine, index), side: "mine", zone: "monsters", index }))
                    let keys = options.length > 1 ? null : options.map(o => o.key)
                    while (!keys) keys = await this.pickCards({ title: card.name, question: "Which monster gains the ATK and battles?", options, n: 1, upTo: false })
                    const boxer = options.find(o => keys.includes(o.key))
                    let next = applyStep({ mine, theirs, step: { do: "move", to: "graveyard" }, picks: [{ card: fallen, side: "mine", zone: "monsters", index: now.own }], me, opponent: them, self, boardNames: names })
                    const gain = Math.max(0, Number(foe.originalAtk != null ? foe.originalAtk : foe.atk) || 0)
                    if (boxer) next = applyStep({ mine: next.mine, theirs: next.theirs, step: { do: "stats", pick: { from: ["monsters"], side: "mine", n: 1 }, atk: gain, def: 0 }, picks: [boxer], me, opponent: them, self, boardNames: names })
                    await this.writeBoards(next.mine, next.theirs, { mine, theirs }, { "duel.pendingAttack": null, "duel.event": { by: me, kind: "stopped" } })
                    mine = next.mine; theirs = next.theirs
                    done.push(`Negate the attack and send ${fallen.name} to the graveyard`)
                    if (!boxer) continue
                    const room = { ...this.roomNow(), [thisBoard]: mine, [thatBoard]: theirs }
                    const fought = lastCounterBattle({ mine, theirs, at: boxer.index, to: now.foe, attacking: now.attacking, stat: (side, i) => currentStats(room, side === "mine" ? thisBoard : thatBoard, i), me, turn: room.duel && room.duel.turn })
                    const after = { ...fought.mine, lifePoints: Math.max(0, (Number(fought.mine.lifePoints) || 0) - gain) }
                    await this.writeBoards(after, fought.theirs, { mine, theirs })
                    mine = after; theirs = fought.theirs
                    done.push(`${boxer.card.name} gains ${gain} ATK and battles ${foe.name}${fought.names.length ? `: ${fought.names.join(" and ")} ${fought.names.length > 1 ? "are" : "is"} destroyed` : ""}${fought.hurt ? ` (${fought.hurt} damage)` : ""}`, `You take ${gain} damage`)
                    continue
                }
                // Equip Shot: the Equip Card moves to their monster, then the two battle at once.
                if (step.do === "equipShot") {
                    const slot = z => (z && z.card ? z.card : z), ready = c => c && c.exists && !c.set && !c.defensePosition
                    const holder = c => (c && c.exists && !c.set && (mine.m1 || []).findIndex((z, i) => i > 0 && ready(slot(z)) && c.equippedTo && c.equippedTo.board === thisBoard && sameCopy(slot(z), c.equippedTo)))
                    const equips = [["mine", mine], ["theirs", theirs]].flatMap(([side, b]) => (b.st || []).map((z, index) => ({ key: `${side}:spelltraps:${index}`, card: slot(z), side, zone: "spelltraps", index }))).filter(o => holder(o.card) > 0)
                    if (!equips.length) throw stop("None of your Attack Position monsters has an Equip Card.")
                    const first = equips.length === 1 ? [equips[0].key] : await this.pickCards({ title: card.name, question: "Move which Equip Card?", options: equips, n: 1, upTo: false })
                    if (!first) throw stop(null)
                    const equip = equips.find(o => first.includes(o.key)), at = holder(equip.card)
                    const foes = (theirs.m1 || []).map((z, index) => ({ key: `theirs:monsters:${index}`, card: slot(z), side: "theirs", zone: "monsters", index })).filter(o => o.index > 0 && ready(o.card))
                    if (!foes.length) throw stop(`${them} has no face-up Attack Position monster.`)
                    const second = foes.length === 1 ? [foes[0].key] : await this.pickCards({ title: card.name, question: `Move ${equip.card.name} to which monster, and battle it?`, options: foes, n: 1, upTo: false })
                    if (!second) throw stop(null)
                    const to = foes.find(o => second.includes(o.key))
                    const moved = applyStep({ mine, theirs, step: { do: "reequip" }, picks: [equip, to], me, opponent: them, self, boardNames: { mine: thisBoard, theirs: thatBoard } })
                    await this.writeBoards(moved.mine, moved.theirs, { mine, theirs })
                    const room = { ...this.roomNow(), [thisBoard]: moved.mine, [thatBoard]: moved.theirs }
                    const now = shotBattle({ mine: moved.mine, theirs: moved.theirs, at, to: to.index, stat: (side, i) => currentStats(room, side === "mine" ? thisBoard : thatBoard, i), me, turn: room.duel && room.duel.turn })
                    await this.writeBoards(now.mine, now.theirs, { mine: moved.mine, theirs: moved.theirs })
                    const from = slot(mine.m1[at])
                    mine = now.mine; theirs = now.theirs
                    done.push(`${equip.card.name} moves to ${to.card.name}, and ${from.name} battles it${now.names.length ? `: ${now.names.join(" and ")} ${now.names.length > 1 ? "are" : "is"} destroyed` : ""}${now.hurt ? ` (${now.hurt} damage)` : ""}`)
                    continue
                }
                // Xyz Xtreme !!: each player reveals an Xyz Monster; yours is chosen first and shown only with theirs.
                if (step.do === "xyzDuel") {
                    const options = candidates({ mine, theirs, extraDeck: this.state.extraDeck, step, self, source: card })
                    if (!options.length) throw stop("You have no Xyz Monster with a low enough Rank in your Extra Deck.")
                    const keys = await this.pickCards({ title: card.name, question: "Reveal which Xyz Monster?", options, n: 1, upTo: false })
                    if (!keys) throw stop(null)
                    const own = options.find(o => keys.includes(o.key)).card
                    const answer = await this.askOpponentChoice({ kind: "revealXyz", n: 1, name: card.name, options: [Number(step.pick.filter.rankMax) || 0], text: "Reveal an Xyz Monster" })
                    mine = this.roomNow()[this.state.thisBoard]
                    theirs = this.roomNow()[this.state.thatBoard]
                    const foe = answer && answer.card, a = Number(own.atk) || 0, b = foe ? Number(foe.atk) || 0 : 0
                    done.push(`Revealed ${own.name} (${a} ATK), and your opponent revealed ${foe ? `${foe.name} (${b} ATK)` : "nothing"}`)
                    if (!foe || a !== b) steps.splice(stepIndex + 1, 0, { do: "lp", who: foe && a < b ? "me" : "opponent", amount: -Math.abs(a - b) })
                    continue
                }
                // Confusion Chaff: their two monsters battle each other, and the direct attack is over.
                if (step.do === "clash") {
                    // Ancient Lamp: another monster of theirs, which you choose, is attacked instead.
                    let chosen = null
                    if (step.pick) {
                        const pa = (this.roomNow().duel || {}).pendingAttack
                        const options = candidates({ mine, theirs, step, self, source: card }).filter(o => pa && o.index !== pa.attackerIndex)
                        if (!options.length) throw stop("Your opponent has no other monster it could attack.")
                        const keys = options.length === 1 ? [options[0].key] : await this.pickCards({ title: card.name, question: "Which monster does it attack instead?", options, n: 1, upTo: false })
                        if (!keys) throw stop(null)
                        chosen = options.find(o => keys.includes(o.key)).index
                    }
                    const now = clashBattle({ mine, theirs, duel: this.roomNow().duel, stat: i => this.statCard(this.state.thatBoard, i), me, chosen })
                    if (now.problem) throw stop(now.problem)
                    await this.writeBoards(now.mine, now.theirs, { mine, theirs }, { "duel.pendingAttack": null })
                    mine = now.mine; theirs = now.theirs
                    done.push(`${now.by} battles ${now.against}${now.names.length ? `, and ${now.names.join(" and ")} ${now.names.length > 1 ? "are" : "is"} destroyed` : ""}${now.hurt ? ` (${now.hurt} damage)` : ""}`)
                    continue
                }
                // Magical Arm Shield, Mirror Gate: the monsters of this attack change sides (tradeForAttack).
                if (step.do === "tradeAttack") {
                    const pa = this.roomNow().duel && this.roomNow().duel.pendingAttack
                    if (!pa || pa.by === me) throw stop("There's no attack to change right now.")
                    let picked = null
                    if (step.how === "take") {
                        const options = candidates({ mine, theirs, step, self, source: card }).filter(o => o.index !== pa.attackerIndex)
                        if (!options.length) throw stop("Your opponent has no other face-up monster you can take control of.")
                        const keys = options.length === 1 ? [options[0].key] : await this.pickCards({ title: card.name, question: "Take control of which monster? It will be attacked instead.", options, n: 1, upTo: false })
                        picked = keys && options.find(o => keys.includes(o.key))
                        if (!picked) throw stop(null)
                    }
                    const now = tradeForAttack({ mine, theirs, pending: pa, how: step.how, picked, turn: this.state.duel.turn, me, opponent: them })
                    if (now.problem) throw stop(now.problem)
                    await this.updateDuel({ [`${this.state.thisBoard}.m1`]: now.mine.m1, [`${this.state.thatBoard}.m1`]: now.theirs.m1, "duel.pendingAttack": now.pending })
                    mine = now.mine; theirs = now.theirs
                    done.push(step.how === "take" ? `Take control of ${picked.card.name}, which is attacked instead` : `Switch control of the battling monsters: ${now.pending.attackerName} attacks ${now.pending.targetName}`)
                    continue
                }
                // Inspection: 1 random card in your opponent's hand, shown to you only.
                if (step.do === "peekHand") {
                    const cards = (theirs.hand || []).filter(Boolean)
                    if (!cards.length) throw stop("Your opponent has no cards in their hand.")
                    const seen = cards[Math.floor(Math.random() * cards.length)]
                    await this.askChoice(card.name, `The card is ${seen.name}.`, ["OK"])
                    if (step.keep) lastPicks = [{ card: seen, side: "theirs", zone: "hand" }] // Royal Writ of Taxation
                    done.push(describeStep(step))
                    continue
                }
                // Goblin Circus: the bottom card of your Deck, shown to both players, goes on top or is banished face-down.
                if (step.do === "bottomCard") {
                    const seen = await this.deckOp("get", { order: "draw" })
                    const bottom = ((seen && seen.drawOrder) || []).slice(-1)[0]
                    if (!bottom) throw stop("Your Deck is empty.")
                    const banish = await this.askChoice(card.name, `The bottom card of your Deck is ${bottom.name}.`, ["Place It on Top", "Banish It Face-Down"]) === 1
                    const r = await this.deckOp("take", { pile: "mainDeck", id: bottom.id, uid: bottom.uid })
                    if (!r.card) throw stop(`${bottom.name} isn't in your Deck any more.`)
                    if (banish) {
                        const now = applyStep({ mine, theirs, step: { do: "move", to: "banished", faceDown: true, pick: { from: ["deck"], side: "mine", filter: {}, n: 1 } }, picks: [{ key: "taken", card: r.card, side: "mine", zone: "taken", index: -1 }], me, opponent: them, turn: this.state.duel && this.state.duel.turn })
                        await this.writeBoards(now.mine, now.theirs, { mine, theirs })
                        mine = now.mine; theirs = now.theirs
                    }
                    else await this.deckOp("put", { pile: "mainDeck", card: r.card, position: "top" })
                    done.push(`Reveal ${bottom.name}, ${banish ? "banished face-down" : "placed on top of the Deck"}`)
                    continue
                }
                // Esper Girl: the top card of your Deck is banished face-down, and remembered (card.tuckedBy).
                if (step.do === "tuckTop") {
                    const seen = await this.deckOp("get", { order: "draw" })
                    const top = ((seen && seen.drawOrder) || [])[0]
                    const r = top ? await this.deckOp("take", { pile: "mainDeck", id: top.id, uid: top.uid }) : {}
                    if (!r.card) throw stop("Your Deck is empty.")
                    const now = applyStep({ mine, theirs, step: { do: "move", to: "banished", faceDown: true, pick: { from: ["deck"], side: "mine", filter: {}, n: 1 } }, picks: [{ key: "taken", card: { ...r.card, tuckedBy: copyKey(card) }, side: "mine", zone: "taken", index: -1 }], me, opponent: them, turn: this.state.duel && this.state.duel.turn })
                    await this.writeBoards(now.mine, now.theirs, { mine, theirs })
                    mine = now.mine; theirs = now.theirs
                    done.push(describeStep(step))
                    continue
                }
                // Spellbook Organization: "Look at the top 3 cards of your Deck, then return them ... in any order".
                if (step.do === "orderTop") {
                    // Orea: as many as the Level of the monster just sent.
                    if (step.ofLevel) step = { ...step, n: levelOf((lastPicks[0] && lastPicks[0].card) || {}) || 1 }
                    if (step.ofMoved) { if (lastMoved < 2) continue; step = { ...step, n: lastMoved } }
                    const seen = await this.deckOp("get", { order: "draw" })
                    const left = [...((seen && seen.drawOrder) || [])].slice(0, step.n)
                    if (!left.length) throw stop("Your Deck is empty.")
                    const order = []
                    while (left.length > 1) {
                        const i = await this.askChoice(card.name, `The top of your Deck, in order: ${left.map(c => c.name).join(", ")}. Which one do you draw ${order.length ? "next" : "first"}?`, left.map(c => c.name))
                        order.push(left.splice(left[i] ? i : 0, 1)[0])
                    }
                    order.push(left[0])
                    // Gishki Mollusk: "to the top or to the bottom of the Deck, in any order".
                    const under = step.askEnd ? await this.askChoice(card.name, order.length === 1 ? `The top card of your Deck is ${order[0].name}. Return it to the top or the bottom?` : "Return them to the top or the bottom of your Deck?", ["Top", "Bottom"]) === 1 : false
                    if (under) for (const c of order) {
                        const r = await this.deckOp("take", { pile: "mainDeck", id: c.id, uid: c.uid })
                        if (r.card) await this.deckOp("put", { pile: "mainDeck", card: r.card, position: "bottom" })
                    }
                    else for (const c of [...order].reverse()) {
                        const r = await this.deckOp("take", { pile: "mainDeck", id: c.id, uid: c.uid })
                        if (r.card) await this.deckOp("put", { pile: "mainDeck", card: r.card, position: "top" })
                    }
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "shuffleDeck") {
                    await this.deckOp("shuffle")
                    done.push(describeStep(step))
                    continue
                }
                // Needle Wall: the die picks one of your opponent's Main Monster Zones.
                if (step.do === "zoneDie") {
                    const zone = 1 + Math.floor(Math.random() * 5)
                    const slot = theirs.m1[zone], there = slot && slot.card ? slot.card : slot
                    if (there && there.exists) {
                        const r = applyStep({ mine, theirs, step: { do: "move", pick: { from: ["monsters"], side: "theirs", filter: {}, n: 1 }, to: "graveyard", destroy: true }, picks: [{ key: `theirs:monsters:${zone}`, card: there, side: "theirs", zone: "monsters", index: zone }], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                        await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                        mine = r.mine
                        theirs = r.theirs
                    }
                    done.push(`Roll a die: ${zone}${there && there.exists ? `; destroy ${there.set ? "the face-down monster" : there.name} in that zone` : "; no monster in that zone"}`)
                    continue
                }
                // Level Retuner, Evolsaur Darwino: "by up to 2".
                if (step.do === "level" && step.by && step.choose) {
                    const most = step.choose, up = step.by > 0
                    const i = await this.askChoice(card.name, `${up ? "Increase" : "Reduce"} the Level by how many?`, Array.from({ length: most }, (_, k) => `${up ? "+" : "-"}${k + 1}`))
                    if (i === null) throw stop(null)
                    step = { ...step, choose: undefined, by: (up ? 1 : -1) * (i + 1) }
                }
                // Gagaga Magician: "declare a Level from 1 to 8".
                if (step.do === "level" && step.choose) {
                    const least = step.chooseMin || 1
                    const i = await this.askChoice(card.name, "Declare a Level:", [...Array.from({ length: step.choose - least + 1 }, (_, k) => `Level ${k + least}`), ...(step.optional ? ["Don't Change"] : [])])
                    // Sirenorca: from 3 to 5, and only if you want to.
                    if (step.optional && (i === null || i > step.choose - least)) { lastMoved = 0; continue }
                    if (i === null) throw stop(null)
                    step = { ...step, choose: undefined, optional: undefined, set: i + least }
                }
                // Crimson Knight Vampire Bram, Sirocco: only the monster just chosen can attack this turn; Dragluon:
                // your opponent's Dragons can't use effects; Final Countdown: you win 20 turns from now.
                if (step.do === "turnLock") {
                    const duelNow = this.state.duel
                    const about = step.about === "self" ? { id: card.id } : step.about === "lastCards" ? { uids: lastPicks.map(p => p.card && copyKey(p.card)).filter(Boolean) } : step.about === "last" && lastPicks[0] ? { id: lastPicks[0].card.id } : step.about === "declaredType" ? { race: declared } : step.about === "declared" && declared ? { names: [].concat(declared) } : step.about === "lastName" && lastPicks[0] ? { names: [lastPicks[0].card.name] } : {}
                    if (duelNow) await this.updateDuel({ "duel.locks": [...(duelNow.locks || []).filter(l => l && l.turn >= duelNow.turn), ...(step.turns || [0]).map(n => ({ by: step.theirs ? them : me, turn: n === "myNext" ? duelNow.turn + (duelNow.turnPlayer === me ? 2 : 1) : n === "theirNext" ? duelNow.turn + (duelNow.turnPlayer === me ? 1 : 2) : duelNow.turn + n, kind: step.kind, source: card.name, ...(step.level ? { level: step.level } : {}), ...(step.race ? { race: step.race } : {}), ...(step.name ? { name: step.name } : {}), ...(step.extra || {}), ...about }))] })
                    done.push(describeStep(step))
                    continue
                }
                // Kuribandit: the top cards of your Deck; one that fits can come to your hand, the rest go.
                if (step.do === "excavateTop") {
                    // The Sylvans: "choose either 1 or 2, then excavate that many cards".
                    let count = step.n
                    if (step.chooseN) {
                        const i = await this.askChoice(card.name, "Excavate how many cards?", Array.from({ length: step.n }, (_, k) => String(k + 1)))
                        count = i == null ? 1 : i + 1
                    }
                    // Sylvan Lotuswain: as many as the cards your opponent controls.
                    if (step.perTheirs) count = ["m1", "st"].flatMap(row => (theirs && theirs[row]) || []).map(z => (z && z.card ? z.card : z)).filter(c => c && c.exists).length
                    if (!count) throw stop(`${them} controls no cards.`)
                    // Gishki Chain only looks (as lookTop does); excavated cards are shown to both players in the log.
                    if (step.shuffle) await this.deckOp("shuffle")
                    const got = step.look ? await this.deckOp("get", { order: "draw" }) : await this.deckOp("excavate", { count, name: card.name })
                    const top = (step.look ? ((got && got.drawOrder) || []).slice(0, count) : got && got.top) || []
                    if (!top.length) throw stop("Your Deck is empty.")
                    // Morphtronic Celfon: only a look, in the same order.
                    if (step.same) { await this.askChoice(card.name, `The top of your Deck, in order: ${top.map(c => c.name).join(", ")}.`, ["Done"]); done.push(`Look at the top ${top.length === 1 ? "card" : `${top.length} cards`} of the Deck`); continue }
                    const options = top.map((c, index) => ({ key: `top:${index}`, card: c, side: "mine", zone: "deck", index })).filter(o => matchesFilter(o.card, step.declaredNames ? { names: declared || [] } : step.filter))
                    // "send any excavated Plant-Type monsters to the Graveyard": all of them, with nothing to choose.
                    const sent = step.takeAll ? options.map(o => o.index) : null
                    // Empress of Prophecy only counts them.
                    const keys = options.length && !sent && !step.tally ? await this.pickCards({ title: card.name, question: `${step.look ? "The top cards are" : "You excavated"} ${top.map(c => c.name).join(", ")}. ${step.to === "field" ? "Special Summon 1" : "Add 1 to your hand"}?`, options, n: 1, upTo: true }) : []
                    const keep = options.find(o => (keys || []).includes(o.key))
                    // Mount Sylvania: a card that isn't sent goes back to the top or the bottom.
                    if (step.askRest && !(sent && sent.length)) {
                        const back = await this.askChoice(card.name, `You excavated ${top[0].name}. Put it back where?`, ["On the top", "On the bottom"])
                        if (back !== 1) { done.push(`Excavate ${top[0].name}; put it back on top of the Deck`); continue }
                    }
                    // Shooting Star Dragon: counted, then shuffled back in.
                    if (step.shuffleBack) {
                        await this.deckOp("shuffle")
                        lastMoved = options.length
                        lastPicks = options
                        done.push(`Excavate ${top.map(c => c.name).join(", ")} (${options.length} Tuner${options.length === 1 ? "" : "s"}) and shuffle them back in`)
                        continue
                    }
                    let now = mine
                    const back = []
                    for (const [i, c] of top.entries()) {
                        const r = await this.deckOp("take", { pile: "mainDeck", id: c.id, uid: c.uid })
                        if (!r.card) continue
                        const to = sent && sent.includes(i) ? step.to : keep && keep.index === i ? (step.to === "field" ? "field" : "hand") : step.rest
                        if (to === "top") { back.push(r.card); continue }
                        // Enchanting Fitting Room: Special Summoned, while there is a free zone.
                        const room = to !== "field" || [1, 2, 3, 4, 5].some(z => vacant((now.m1 || [])[z]))
                        if (to === "bottom" || !room) { await this.deckOp("put", { pile: "mainDeck", card: r.card, position: "bottom" }); continue }
                        const position = to === "field" ? (await this.askPosition(c.name)) || "attack" : null
                        now = applyStep({ mine: { ...now, hand: now.hand }, theirs, step: { do: "move", pick: { from: ["deck"], side: "mine", filter: {}, n: 1 }, to, ...(position ? { position } : {}) }, picks: [{ key: `top:${i}`, card: { ...r.card, ...(to === "graveyard" ? { excavated: this.state.duel && this.state.duel.turn } : {}) }, side: "mine", zone: "taken", index: i }], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self }).mine
                    }
                    // Diamond Dude: that Spell can be used in your next turn's Main Phase.
                    if (step.dude && sent && sent.length && this.state.duel) { const g = now.graveyard || []; now = { ...now, graveyard: g.map((c, i) => (i === g.length - 1 ? { ...c, dudeTurn: this.state.duel.turn + 2 } : c)) } }
                    await this.writeBoards(now, theirs, { mine, theirs })
                    mine = now
                    // Gishki Chain: the rest go back on top, in the order you choose.
                    const order = []
                    while (back.length > 1) {
                        const i = await this.askChoice(card.name, order.length ? "Which card goes next?" : "Which card goes on top of your Deck?", back.map(c => c.name))
                        order.push(...back.splice(i == null ? 0 : i, 1))
                    }
                    for (const c of [...order, ...back].reverse()) await this.deckOp("put", { pile: "mainDeck", card: c, position: "top" })
                    if (step.look) { done.push(`Look at the top ${top.length} cards of the Deck${keep ? `; add ${keep.card.name} to your hand` : ""}`); continue }
                    if (step.tally) { lastMoved = options.length; lastPicks = options }
                    done.push(`Excavate ${top.map(c => c.name).join(", ")}${keep ? (step.to === "field" ? `; Special Summon ${keep.card.name}` : `; add ${keep.card.name} to your hand`) : ""}${sent && sent.length ? `; ${sent.map(i => top[i].name).join(", ")} to ${step.to === "hand" ? "your hand" : step.to === "field" ? "the field" : "the graveyard"}` : ""}`)
                    continue
                }
                // Dark Tinker: "look at the top card of your Deck, then return it to the top or the bottom".
                // Chick the Yellow, Peeking Goblin, Conscription: the other player's Deck, by the server (special-effects.js THEIR_TOP).
                if (step.do === "theirTop") {
                    const ask = extra => this.deckOp("special", { name: card.name, id: card.id, uid: card.uid, theirTop: true, ...extra })
                    let extra
                    if (step.mode === "name") {
                        const declared = await this.askName({ title: card.name, question: `Declare a monster's name. If ${them} has it in their Deck, 1 copy goes to their hand.`, search: this.searchNames })
                        if (!declared) throw stop("No card name was declared.")
                        extra = { declared }
                    } else if (step.mode === "guess") {
                        const kinds = ["Fusion", "Synchro", "Xyz"], i = await this.askChoice(card.name, "Declare which card type?", kinds)
                        extra = { declared: kinds[i || 0] }
                    } else if (step.mode === "extra") {
                        const { top = [] } = (await ask({})) || {}
                        if (!top.length) throw stop(`${them}'s Extra Deck is empty.`)
                        const options = top.map((c, index) => ({ key: `extra:${index}`, card: c, side: "theirs", zone: "extraDeck", index })), n = Math.min(step.n || 1, options.length)
                        let keys = null
                        while (!keys) keys = await this.pickCards({ title: card.name, question: `Send ${n} card${n === 1 ? "" : "s"} from ${them}'s Extra Deck to the graveyard.`, options, n, upTo: false })
                        extra = { put: options.filter(o => keys.includes(o.key)).map(o => copyKey(o.card)) }
                    } else if (["fusions", "purge", "lure", "bury", "parasite"].includes(step.mode)) {
                        extra = {}
                    } else {
                        const { top = [] } = (await ask({})) || {}
                        if (!top.length) throw stop(`${them}'s Deck is empty.`)
                        const names = top.map(c => c.name), said = names.join(", ")
                        if (step.mode === "ends") extra = { put: (await this.askChoice(card.name, `The top card of ${them}'s Deck is ${said}. Put it back where?`, ["On the top", "On the bottom"])) === 1 ? "bottom" : "top" }
                        if (step.mode === "pair") extra = { put: top.length > 1 && (await this.askChoice(card.name, `The top 2 cards of ${them}'s Deck are ${said}. Which one goes on top?`, names)) === 1 ? "swap" : "same" }
                        if (step.mode === "look") { await this.askChoice(card.name, `The top of ${them}'s Deck, in order: ${said}.`, ["Done"]); extra = { put: "same" } }
                        if (step.mode === "conscript") extra = { put: canConscript(top[0]) && (await this.askPosition(top[0].name)) === "defense" ? "defense" : "attack" }
                        if (step.mode === "banish") extra = { put: copyKey(top[(await this.askChoice(card.name, "Banish which card? The others are shuffled into the Deck.", names)) || 0]) }
                        if (step.mode === "order") {
                            const left = [...top], order = []
                            for (const question of ["Which card goes to the bottom of the Deck?", "Which card goes on top?"]) {
                                if (left.length < 2 && order.length) break
                                order.push(left.splice((await this.askChoice(card.name, question, left.map(c => c.name))) || 0, 1)[0])
                            }
                            extra = { put: [...order, ...left].map(copyKey) }
                        }
                    }
                    const before = [mine, theirs].map(b => JSON.stringify([b.hand, b.graveyard, b.banishedZone, b.m1, b.deckCount, b.lifePoints])).join("|")
                    await ask(extra)
                    if (["name", "conscript", "banish", "fusions", "guess", "purge", "extra", "bury"].includes(step.mode)) await this.waitForRoom(st => [st[st.thisBoard], st[st.thatBoard]].map(b => JSON.stringify([b.hand, b.graveyard, b.banishedZone, b.m1, b.deckCount, b.lifePoints])).join("|") !== before, 2500)
                    mine = this.state[this.state.thisBoard]
                    theirs = this.state[this.state.thatBoard]
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "lookTop") {
                    const seen = await this.deckOp("get", { order: "draw" })
                    const top = ((seen && seen.drawOrder) || [])[0]
                    if (!top) throw stop("Your Deck is empty.")
                    const i = await this.askChoice(card.name, `The top card of your Deck is ${top.name}. Put it back where?`, ["On the top", "On the bottom"])
                    if (i === 1) {
                        const r = await this.deckOp("take", { pile: "mainDeck", id: top.id, uid: top.uid })
                        if (r.card) await this.deckOp("put", { pile: "mainDeck", card: r.card, position: "bottom" })
                    }
                    done.push(describeStep(step))
                    continue
                }
                // A Hero Emerges: 1 random card of your hand, Summoned if it can be, or else sent to the graveyard.
                if (step.do === "heroEmerges") {
                    const hand = (mine.hand || []).map((c, index) => ({ key: `mine:hand:${index}`, card: c, side: "mine", zone: "hand", index })).filter(o => o.card)
                    if (!hand.length) throw stop("You have no cards in your hand.")
                    const drawn = hand[Math.floor(Math.random() * hand.length)]
                    const can = /Monster/.test(drawn.card.type || "") && !summonProblems(drawn.card, { how: "special", from: "hand", boards: [mine, theirs], duel: this.state.duel, username: me }).length && [1, 2, 3, 4, 5].some(i => vacant(mine.m1[i]))
                    const position = can ? await this.askPosition(drawn.card.name) : null
                    const r = applyStep({ mine, theirs, step: { do: "move", pick: { from: ["hand"], side: "mine", filter: {}, n: 1 }, to: can ? "field" : "graveyard" }, picks: [drawn], me, opponent: them, position, turn: this.state.duel && this.state.duel.turn, self })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine; theirs = r.theirs
                    done.push(`${drawn.card.name} was chosen: ${can ? "Special Summon it" : "it goes to the graveyard"}`)
                    continue
                }
                // Tailor of the Fickle: an Equip Card on a monster goes to another one.
                if (step.do === "reequip") {
                    const all = [["mine", mine], ["theirs", theirs]].flatMap(([side, b]) => (b.st || []).map((z, index) => ({ key: `${side}:spelltraps:${index}`, card: z && z.card ? z.card : z, side, zone: "spelltraps", index }))).filter(o => (!step.onSelf || (o.card && isIt(o.card.equippedTo, copyKey(card)))) && o.card && o.card.exists && !o.card.set && o.card.equippedTo && (o.card.race === "Equip" || /Monster/.test(o.card.type || ""))
                        && (!step.side || o.side === step.side) && (!step.filter || matchesFilter(o.card, step.filter)) && !(step.to === "self" && isIt(o.card.equippedTo, copyKey(card))))
                    if (!all.length) throw stop("No monster has an Equip Card.")
                    const first = all.length === 1 ? [all[0].key] : await this.pickCards({ title: card.name, question: "Switch which Equip Card?", options: all, n: 1, upTo: false })
                    if (!first) throw stop(null)
                    const equip = all.find(o => first.includes(o.key))
                    // (The acting card is left out of its own choices, so "to this card" is built here.)
                    const to = step.to === "self" ? [{ key: "self", card: (z => (z && z.card ? z.card : z))(mine.m1[self.index]), side: "mine", zone: "monsters", index: self.index }] : candidates({ mine, theirs, step: { do: "position", pick: { from: ["monsters"], side: "either", filter: { kind: "monster", faceUp: true }, n: 1 } }, self, source: card }).filter(o => !sameCopy(o.card, equip.card.equippedTo) && (equip.card.race !== "Equip" || canEquip(equip.card, o.card, { sameSide: o.side === equip.side, alone: ((o.side === "mine" ? mine : theirs).m1 || []).map(z => (z && z.card ? z.card : z)).filter(c => c && c.exists).length === 1 })))
                    if (!to.length) throw stop("There's no other monster it could go on.")
                    const second = step.to === "self" ? [to[0].key] : await this.pickCards({ title: card.name, question: `Equip ${equip.card.name} to which monster?`, options: to, n: 1, upTo: false })
                    if (!second) throw stop(null)
                    const r = applyStep({ mine, theirs, step, picks: [equip, to.find(o => second.includes(o.key))], me, opponent: them, self, boardNames: { mine: thisBoard, theirs: thatBoard } })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine; theirs = r.theirs
                    done.push(`Switch ${equip.card.name} to another monster`)
                    continue
                }
                // Formula Synchron, T.G. Wonder Magician: a Synchro Summon with this card, now.
                if (step.do === "synchroNow") {
                    // Urgent Tuning: any monsters you control, not one in particular.
                    const own = self.zone === "monsters" ? self.index : null
                    const fits = (this.state.extraDeck || []).filter(c => isSynchroMonster(c) && synchroSets(c, (mine.m1 || []).map((z, index) => ({ card: z && z.card ? z.card : z, index })), own).length)
                    const options = fits.map((c, index) => ({ key: `mine:extraDeck:${c.id}:${index}`, card: c, side: "mine", zone: "extraDeck", index }))
                    if (!options.length) throw stop(own == null ? "You have no Synchro Monster you can Synchro Summon with your monsters." : "You have no Synchro Monster you can Synchro Summon using this card.")
                    const keys = await this.pickCards({ title: card.name, question: "Synchro Summon which monster?", options, n: 1, upTo: false })
                    if (!keys) throw stop(null)
                    const chosen = options.find(o => keys.includes(o.key)).card
                    this.setState({ synchroSummon: { card: chosen, index: own, requirement: synchroRequirement(chosen), chosen: own == null ? [] : [own] } })
                    done.push(`Synchro Summon ${chosen.name}${own == null ? "" : " using this card"}`)
                    continue
                }
                // "Immediately after this effect resolves, Xyz Summon ... using those 2 monsters only".
                if (step.do === "xyzNow") {
                    const row = (mine.m1 || []).map((z, index) => ({ card: z && z.card ? z.card : z, index })).filter(o => o.index && o.card && o.card.exists && !o.card.set)
                    const pool = step.using ? row.filter(o => matchesFilter(o.card, { named: step.using })) : row.filter(o => lastPicks.some(p => p.card && copyKey(p.card) === copyKey(o.card)))
                    const materialsFor = (c) => {
                        const need = xyzRequirement(c)
                        // A material line the app can't read: their Level must match its Rank.
                        const fit = pool.filter(o => !materialProblem(o.card, need) && !xyzLevelLock(this.state.duel, me, o.card) && (need.level || levelOf(o.card) === Number(c.rank || c.level)))
                        return step.using ? (fit.length >= need.min ? fit : null) : fit.length === pool.length && pool.length >= need.min && (!need.max || pool.length <= need.max) ? fit : null
                    }
                    const options = (this.state.extraDeck || []).map((c, index) => ({ key: `mine:extraDeck:${c.id}:${index}`, card: c, side: "mine", zone: "extraDeck", index })).filter(o => isXyzMonster(o.card) && matchesFilter(o.card, step.filter || {}) && materialsFor(o.card))
                    if (!options.length) { await this.askChoice(card.name, "You have no Xyz Monster you can Xyz Summon with them.", ["OK"]); continue }
                    const keys = await this.pickCards({ title: card.name, question: "Xyz Summon which monster?", options, n: 1, upTo: true })
                    if (!keys || !keys.length) continue
                    const chosen = options.find(o => keys.includes(o.key)).card
                    const used = materialsFor(chosen)
                    this.setState({ xyzSummon: { card: chosen, anchor: used[0].index, chosen: step.using ? [used[0].index] : used.map(o => o.index), requirement: xyzRequirement(chosen), source: { from: "extraDeck" }, only: used.map(o => o.index), fixed: !step.using } })
                    done.push(describeStep(step))
                    continue
                }
                // Painful Choice, Power Tool Dragon: cards of your Deck shown; one of them (your opponent's
                // choice, or at random) goes to your hand, the rest to the graveyard or back into the Deck.
                if (step.do === "revealPick") {
                    const options = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: [], step, self, source: card })
                    if (options.length < step.pick.n) throw stop(`You need ${step.pick.n} cards for this in your Deck; you have ${options.length}.`)
                    const keys = await this.pickCards({ title: card.name, question: `Show ${step.pick.n} cards from your Deck to your opponent`, options, n: step.pick.n, upTo: false })
                    if (!keys) throw stop(null)
                    const shown = options.filter(o => keys.includes(o.key))
                    let at = Math.floor(Math.random() * shown.length)
                    if (step.chooser === "opponent") {
                        const answer = await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: shown.map(o => o.card.name), text: step.question })
                        if (answer && shown[answer.index]) at = answer.index
                    }
                    const taken = []
                    for (const o of shown.filter((o, i) => step.rest === "graveyard" || i === at)) {
                        const r = await this.deckOp("take", { pile: "mainDeck", id: o.card.id, uid: o.card.uid })
                        if (!r.card) throw stop(`${o.card.name} isn't in your Deck any more.`)
                        mine = { ...mine, hand: r.hand, graveyard: r.graveyard }
                        taken.push({ ...o, card: r.card, zone: "taken", kept: o === shown[at] })
                    }
                    let now = mine
                    for (const o of taken) now = applyStep({ mine: now, theirs, step: { do: "move", pick: step.pick, to: o.kept ? "hand" : "graveyard" }, picks: [o], me, opponent: them }).mine
                    await this.writeBoards(now, theirs, { mine, theirs })
                    mine = now
                    await this.deckOp("shuffle")
                    done.push(`Show ${shown.map(o => o.card.name).join(", ")}; ${shown[at].card.name} goes to the hand${step.rest === "graveyard" ? ", and the rest to the graveyard" : ""}`)
                    continue
                }
                // Ordeal of a Traveler: your opponent calls the kind of 1 random card in your hand; a wrong
                // call goes on to the next step, a right one ends the effect.
                if (step.do === "theirGuess") {
                    const hand = (mine.hand || []).filter(Boolean)
                    if (!hand.length) throw stop("You have no cards in your hand.")
                    const drawn = hand[Math.floor(Math.random() * hand.length)]
                    const kinds = ["Monster", "Spell", "Trap"]
                    const answer = await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: kinds, text: "Call the type of 1 random card in their hand" })
                    const called = kinds[answer ? answer.index : Math.floor(Math.random() * 3)]
                    const right = new RegExp(called).test(drawn.type || "")
                    done.push(`${them} called ${called}; the card was ${drawn.name}, so they were ${right ? "right" : "wrong"}`)
                    if (right) break
                    continue
                }
                // Ominous Fortunetelling: you call it; wrong stops here.
                if (step.do === "myGuess") {
                    const hand = (theirs.hand || []).filter(Boolean)
                    if (!hand.length) throw stop("Your opponent has no cards in their hand.")
                    const shown = hand[Math.floor(Math.random() * hand.length)], kinds = ["Monster", "Spell", "Trap"]
                    const i = await this.askChoice(card.name, "Call the type of 1 random card in your opponent's hand:", kinds)
                    if (i === null || i < 0) throw stop(null)
                    const right = new RegExp(kinds[i]).test(shown.type || "")
                    done.push(`${me} called ${kinds[i]}; the card was ${shown.name}, so they were ${right ? "right" : "wrong"}`)
                    if (!right) break
                    continue
                }
                // Rare Value: your opponent picks 1 of your cards; the next step is about it.
                if (step.do === "theirChoiceOf") {
                    const options = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step, self, source: card })
                    if (!options.length) throw stop("There is nothing for them to choose.")
                    const answer = options.length === 1 ? { index: 0 } : await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: options.map(o => o.card.name), text: "Choose 1 of these cards" })
                    lastPicks = [options[answer ? answer.index : 0] || options[0]]
                    const rest = options.filter(o => o !== lastPicks[0])
                    offered = { rest: rest.map(o => copyKey(o.card)), lower: rest.every(o => Number(lastPicks[0].card.levelNow ?? lastPicks[0].card.level) < Number(o.card.levelNow ?? o.card.level)) }
                    lastMoved = 1
                    done.push(`${them} chose ${lastPicks[0].card.name}`)
                    continue
                }
                // Magical Hats: 2 Spells/Traps from your Deck and a monster of yours.
                if (step.do === "magicHats") {
                    const look = { mine, theirs, mainDeck: this.state.mainDeck, extraDeck: [], self, source: card }
                    const own = candidates({ ...look, step: { do: "position", pick: { from: ["monsters"], side: "mine", filter: { kind: "monster" }, n: 1 } } })
                    const deck = candidates({ ...look, step: { do: "move", pick: { from: ["deck"], side: "mine", filter: { kind: "spelltrap" }, n: 2 } } })
                    if (!own.length || deck.length < 2) throw stop("You need a monster on your field and 2 Spell or Trap Cards in your Deck.")
                    if (own[0] && [1, 2, 3, 4, 5].filter(i => vacant(mine.m1[i])).length < 2) throw stop("You need 2 free Monster Zones.")
                    const which = own.length === 1 ? [own[0].key] : await this.pickCards({ title: card.name, question: "Hide which monster?", options: own, n: 1, upTo: false })
                    if (!which) throw stop(null)
                    const keys = await this.pickCards({ title: card.name, question: "Choose 2 Spell/Trap Cards from your Deck", options: deck, n: 2, upTo: false })
                    if (!keys) throw stop(null)
                    const hats = []
                    for (const o of deck.filter(o => keys.includes(o.key))) {
                        const r = await this.deckOp("take", { pile: "mainDeck", id: o.card.id, uid: o.card.uid })
                        if (!r.card) throw stop(`${o.card.name} isn't in your Deck any more.`)
                        mine = { ...mine, hand: r.hand, graveyard: r.graveyard }
                        hats.push({ ...o, card: r.card, zone: "taken" })
                    }
                    const r = applyStep({ mine, theirs, step, picks: [own.find(o => which.includes(o.key)), ...hats], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                    if (r.blocked) throw stop(r.blocked)
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine
                    await this.deckOp("shuffle")
                    done.push("Hide 1 monster among 2 cards from the Deck, face-down")
                    continue
                }
                // Earthshaker, Battle of the Elements: your opponent declares one of these Attributes.
                if (step.do === "theyPickAttribute") {
                    const seen = step.of === "said" ? [].concat(declared || []) : [...new Set((theirs.m1 || []).map(z => (z && z.card ? z.card : z)).filter(c => c && c.exists && !c.set).map(c => c.attribute))]
                    const answer = seen.length < 2 ? { index: 0 } : await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: seen, text: step.ask })
                    mine = this.roomNow()[this.state.thisBoard]
                    theirs = this.roomNow()[this.state.thatBoard]
                    declared = seen[(answer && answer.index) || 0] || null
                    if (declared) done.push(`${them} chose ${declared}`)
                    continue
                }
                if (step.do === "declare" && step.what === "attribute" && (step.times || step.perOwnGrave)) {
                    const said = []
                    // Disciple of the Forbidden Spell: one for each copy of it in your graveyard.
                    const times = step.perOwnGrave ? Math.min(ALL_ATTRIBUTES.length, (mine.graveyard || []).filter(c => c && c.name === step.perOwnGrave).length) : step.times
                    if (!times) throw stop(`There is no "${step.perOwnGrave}" in your graveyard, so no Attribute is declared.`)
                    while (said.length < times) {
                        const left = ALL_ATTRIBUTES.filter(a => !said.includes(a))
                        const i = await this.askChoice(card.name, said.length ? `You chose ${said.join(", ")}. Choose another Attribute:` : "Choose an Attribute:", left)
                        if (i == null) throw stop("No Attribute was chosen.")
                        said.push(left[i])
                    }
                    declared = said
                    done.push(`declare ${said.join(" and ")}`)
                    continue
                }
                if (step.do === "declare") {
                    const key = step.what === "attribute" ? "attribute" : "race"
                    const seen = step.any ? (key === "attribute" ? ALL_ATTRIBUTES : ALL_TYPES) : [...new Set((step.own ? [mine] : [mine, theirs]).flatMap(b => ((b && b.m1) || []).map(z => (z && z.card ? z.card : z))).filter(c => c && c.exists && !c.set && /Monster/.test(c.type || "") && c[key]).map(c => c[key]))]
                    if (!seen.length && step.own) { declared = null; continue }
                    if (!seen.length) throw stop(`There are no face-up monsters on the field to declare ${key === "race" ? "a Type" : "an Attribute"} of.`)
                    const i = seen.length === 1 ? 0 : await this.askChoice(card.name, `Declare 1 ${key === "race" ? "Type of monster" : "Attribute"}:`, seen)
                    if (i === null) throw stop("No Type was declared.")
                    declared = step.also ? { race: declared, [key]: seen[i] } : seen[i]
                    done.push(`declare ${seen[i]}`)
                    continue
                }
                // "..., and if you do, ...": only if the step before moved a card.
                const prev = steps[stepIndex - 1]
                if (step.ifDone && prev && (prev.do === "move" || prev.do === "token") && lastMoved === 0) break
                // Crop Circles: "If you fail to find a monster to Special Summon, you take 2000 damage."
                if (step.unlessDone && lastMoved > 0) continue
                // Dragon Shrine: "then, if that monster is a Dragon Normal Monster, you can ...".
                if (step.ifLastIs && !(lastPicks[0] && lastPicks[0].card && matchesFilter(lastPicks[0].card, declaredFilter(step.ifLastIs, declared)))) { lastMoved = 0; continue }
                // "You can ...": the player may skip it.
                if (step.optional && (await this.askChoice(card.name, `${describeStep(step)}?`, ["Do It", "Skip"])) !== 0) {
                    lastMoved = 0
                    continue
                }
                if (step.do === "fusion") {
                    // Choose the Fusion Monster, then its materials; the materials go to the graveyard.
                    const look = { mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, self }
                    const fusionStep = { do: "move", pick: { from: ["extraDeck"], side: "mine", filter: step.filter, n: 1 }, to: "field", ...(step.endPhase ? { endPhase: step.endPhase } : {}) }
                    let fusions = candidates({ ...look, step: fusionStep })
                    if (!fusions.length) throw stop("You have no Fusion Monster in your Extra Deck for this.")
                    // Metamorphosis and The Eye of Timaeus: one monster first (the Tribute, or the target), then
                    // a Fusion Monster that matches it (its Level, or a material it lists).
                    let firstPick = null
                    if (step.materials.sameLevel || step.materials.listed) {
                        const firstStep = step.materials.listed
                            ? { do: "move", pick: step.materials.target, to: "graveyard" }
                            : { do: "move", pick: { from: ["monsters"], side: "mine", filter: { kind: "monster" }, n: 1 }, to: "graveyard", cost: true, tribute: true }
                        const fits = (o, f) => step.materials.sameLevel ? Number(f.card.level) === Number(o.card.level) && !o.card.set : fusionMaterials(f.card).text.includes(`"${o.card.name}"`)
                        const firsts = candidates({ ...look, step: firstStep }).filter(o => fusions.some(f => fits(o, f)))
                        if (!firsts.length) throw stop(step.materials.sameLevel ? "You control no face-up monster with the same Level as a Fusion Monster in your Extra Deck." : "You control no monster that a Fusion Monster in your Extra Deck lists as a material.")
                        const firstKeys = await this.pickCards({ title: card.name, question: step.materials.sameLevel ? "Tribute which monster?" : "Target which monster?", options: firsts, n: 1, upTo: false })
                        if (!firstKeys) throw stop(null)
                        firstPick = { ...firsts.find(o => firstKeys.includes(o.key)) }
                        fusions = fusions.filter(f => fits(firstPick, f))
                    }
                    const fusionKeys = await this.pickCards({ title: card.name, question: "Which Fusion Monster?", options: fusions, n: 1, upTo: false })
                    if (!fusionKeys) throw stop(null)
                    const fusion = { ...fusions.find(o => fusionKeys.includes(o.key)) }
                    const need = fusionMaterials(fusion.card)
                    // Chain Material: materials banished from the field, Deck, hand or graveyard; destroyed in the End Phase.
                    const anywhere = !firstPick && !step.materials.withSelf && markOf(this.state.duel, me, "chainMaterial")
                        && (await this.askChoice("Chain Material", `Banish ${fusion.card.name}'s materials from your field, Deck, hand or graveyard? It's destroyed during the End Phase.`, ["Use Chain Material", "Fusion Summon as Usual"])) === 0
                    const materialStep = anywhere ? { do: "move", pick: { from: ["monsters", "hand", "graveyard", "deck"], side: "mine", filter: { kind: "monster" }, n: need.count, upTo: false }, to: "banished" } : { do: "move", pick: { from: step.materials.from, side: step.materials.side, filter: { kind: "monster" }, n: need.count, upTo: false }, to: step.materials.to || "graveyard", ...(step.materials.tribute ? { tribute: true, cost: true } : {}) }
                    if (firstPick) {
                        const taken = await this.deckOp("take", { pile: "extraDeck", id: fusion.card.id, uid: fusion.card.uid })
                        if (!taken.card) throw stop(`${fusion.card.name} isn't in your Extra Deck any more.`)
                        mine = { ...mine, hand: taken.hand, graveyard: taken.graveyard }
                        const sent = applyStep({ mine, theirs, step: { ...materialStep, pick: { ...materialStep.pick, n: 1 } }, picks: [firstPick], me, opponent: them })
                        const position = await this.askPosition(fusion.card.name)
                        const summoned = applyStep({ mine: sent.mine, theirs: sent.theirs, step: fusionStep, picks: [{ ...fusion, card: taken.card, zone: "taken" }], me, opponent: them, position, turn: this.state.duel && this.state.duel.turn })
                        await this.writeBoards(summoned.mine, summoned.theirs, { mine, theirs })
                        mine = summoned.mine
                        theirs = summoned.theirs
                        done.push(`${step.materials.sameLevel ? "Tribute" : "Fusion Summon using"} ${firstPick.card.name}${step.materials.sameLevel ? " and Special Summon" : ":"} ${fusion.card.name}`)
                        continue
                    }
                    // Gladiator Beast Tygerius, the Dustons: "cannot be used as a Fusion Material".
                    const withSelf = step.materials.withSelf && self && self.zone === "monsters" ? [{ key: `mine:monsters:${self.index}`, card, side: "mine", zone: "monsters", index: self.index }] : []
                    const materials = [...withSelf, ...candidates({ ...look, step: materialStep })].filter(o => (withSelf.includes(o) || !(self && sameCopy(o.card, card) && o.zone === self.zone && o.index === self.index)) && !materialBlock(o.card, "fusion", fusion.card))
                    const fitting = materials.filter(o => withSelf.includes(o) || mayBeMaterial(fusion.card, o.card))
                    materials.splice(0, materials.length, ...fitting)
                    if (materials.length < Math.min(2, need.count) || !canFuse(fusion.card, materials.map(o => o.card))) throw stop(`You don't have enough monsters for ${fusion.card.name}'s Fusion Materials.`)
                    const materialKeys = await this.pickCards({ title: fusion.card.name, question: `Fusion Materials: ${need.text}`, options: materials, n: need.upTo ? materials.length : Math.min(need.count, materials.length), upTo: need.upTo })
                    if (!materialKeys || !materialKeys.length) throw stop(null)
                    const used = materials.filter(o => materialKeys.includes(o.key)).map(o => ({ ...o }))
                    if (withSelf.length && !used.some(o => o.key === withSelf[0].key)) throw stop(`${card.name} must be one of the materials.`)
                    const unfit = fusionProblem(fusion.card, used.map(o => o.card))
                    if (unfit) throw stop(unfit)
                    if (anywhere) {
                        fusionStep.endPhase = "destroy"
                        const deck = used.filter(o => o.zone === "deck")
                        for (const o of deck) {
                            const r = await this.deckOp("take", { pile: "mainDeck", id: o.card.id, uid: o.card.uid })
                            if (!r.card) throw stop(`${o.card.name} isn't in your Deck any more.`)
                            o.card = r.card
                            o.zone = "taken"
                        }
                        if (deck.length) await this.deckOp("shuffle")
                    }
                    const taken = await this.deckOp("take", { pile: "extraDeck", id: fusion.card.id, uid: fusion.card.uid })
                    if (!taken.card) throw stop(`${fusion.card.name} isn't in your Extra Deck any more.`)
                    mine = { ...mine, hand: taken.hand, graveyard: taken.graveyard }
                    // The hand or graveyard the server sent back doesn't move the chosen hand cards.
                    const sent = applyStep({ mine, theirs, step: materialStep, picks: used, me, opponent: them })
                    // De-Fusion and Fusion Recovery: the materials are remembered (materialsUsed, usedAsMaterial).
                    const usedIds = used.map(o => copyKey(o.card))
                    sent.mine = { ...sent.mine, graveyard: sent.mine.graveyard.map(c => c && usedIds.includes(copyKey(c)) ? { ...c, usedAsMaterial: "fusion" } : c) }
                    const position = await this.askPosition(fusion.card.name)
                    // Power Bond: it gains its original ATK, and that much is owed in the End Phase.
                    const remembered = { ...taken.card, materialsUsed: used.map(o => ({ id: o.card.id, name: o.card.name, atk: Number(o.card.atk) || 0 })) }
                    const bonded = step.powerBond ? { ...remembered, gained: { ...(taken.card.gained || {}), atk: (Number(taken.card.gained && taken.card.gained.atk) || 0) + (Number(taken.card.atk) || 0) } } : remembered
                    const summoned = applyStep({ mine: sent.mine, theirs: sent.theirs, step: fusionStep, picks: [{ ...fusion, card: bonded, zone: "taken" }], me, opponent: them, position, turn: this.state.duel && this.state.duel.turn })
                    const duelNow = this.state.duel
                    const owed = step.powerBond && duelNow ? { "duel.powerBond": [...(duelNow.powerBond || []).filter(x => x && x.turn >= duelNow.turn), { user: me, turn: duelNow.turn, damage: Number(taken.card.atk) || 0 }] } : {}
                    await this.writeBoards(summoned.mine, summoned.theirs, { mine, theirs }, owed)
                    mine = summoned.mine
                    theirs = summoned.theirs
                    // Parallel World Fusion: the banished materials are shuffled into the Deck.
                    for (const { side, card: back } of sent.toDeck || []) if (side === "mine") await this.deckOp("put", { pile: /Fusion|Synchro|XYZ/.test(back.type || "") ? "extraDeck" : "mainDeck", card: back, position: "shuffle" })
                    done.push(`Fusion Summon ${fusion.card.name} using ${used.map(o => o.card.name).join(" and ")}`)
                    continue
                }
                // De-Fusion, De-Synchro: the monster just returned remembered its materials (materialsUsed).
                // All of them must be in your graveyard, with room on the field for them.
                if (step.do === "summonMaterials") {
                    const back = lastPicks[0] && lastPicks[0].card
                    // T.G. Recipro Dragonfly: only the Synchro Monsters among them.
                    const used = ((back && back.materialsUsed) || []).filter(u => !step.only || new RegExp(step.only, "i").test(`${(mine.graveyard.find(c => c && sameCopy(c, u)) || u).type || step.only}`))
                    const where = used.map(u => mine.graveyard.findIndex(c => c && sameCopy(c, u)))
                    const free = [1, 2, 3, 4, 5].filter(i => vacant(mine.m1[i])).length
                    if (!used.length || where.some(i => i < 0)) { done.push(`${back ? back.name : "Its"} materials aren't all in your graveyard`); continue }
                    if (free < used.length) { done.push(`No room on the field for ${back.name}'s materials`); continue }
                    const picks = where.map(i => ({ key: `mine:graveyard:${mine.graveyard[i].id}:${i}`, card: mine.graveyard[i], side: "mine", zone: "graveyard", index: i }))
                    const position = await this.askPosition(picks.map(p => p.card.name).join(" and "))
                    const summon = { do: "move", pick: { from: ["graveyard"], side: "mine", filter: {}, n: picks.length, all: false, upTo: false }, to: "field" }
                    const r = applyStep({ mine, theirs, step: summon, picks, me, opponent: them, position, turn: this.state.duel && this.state.duel.turn })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine
                    theirs = r.theirs
                    done.push(`Special Summon ${picks.map(p => p.card.name).join(" and ")}`)
                    continue
                }
                // A lasting effect (Tyrant's Temper's shield) applies while the card is face-up: nothing to do now.
                if (step.do === "lasting") {
                    done.push(describeStep(step))
                    continue
                }
                // Tokens (Scapegoat): placed in the free Monster Zones, in the position the card says or one you choose.
                // Counters (server/shared/counters.js): placed on or taken off this card (or your cards).
                // A counter placed on a card you choose (Apprentice Magician) is picked like any other step.
                if ((step.do === "counter" && !step.pick) || step.do === "uncounter" || step.do === "needCounters") {
                    // Magical Exemplar: "remove any number of Spell Counters from this card": how many.
                    if (step.do === "uncounter" && step.n === "all") {
                        const row = self && self.zone === "monsters" ? mine.m1 : mine.st
                        const here = self && row[self.index] && (row[self.index].card || row[self.index])
                        const have = Number(here && here.counters) || 0
                        if (!have) throw stop(`${card.name} has no counters to remove.`)
                        step = { ...step, n: have }
                    }
                    if (step.do === "uncounter" && step.n === "any") {
                        const slot = self && self.zone === "monsters" ? mine.m1[self.index] : self && self.zone === "spelltraps" ? mine.st[self.index] : null
                        const here = slot && slot.card ? slot.card : slot
                        const have = Number(here && here.counters) || 0
                        // Chaos Zone: "4 or more".
                        // Only a number some monster's Level matches, when the next step needs one (Magical Exemplar).
                        const after = effect.steps.find(s => s.pick && s.pick.levelOfRemoved)
                        const fits = n => !after || candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: withCount(after, mine, [], n, null, { theirs, self }), self, source: card }).length > 0
                        const counts = Array.from({ length: have }, (_, i) => i + 1).filter(n => n >= (step.min || 1) && fits(n))
                        if (after && have >= (step.min || 1) && !counts.length) throw stop("No monster's Level matches a number of counters you can remove.")
                        if (step.min && !counts.length) throw stop(`${card.name} needs ${step.min} or more counters (it has ${have}).`)
                        const i = counts.length === 1 ? 0 : await this.askChoice(card.name, `Remove how many counters from ${card.name}? (It has ${have}.)`, counts.map(String))
                        if (i == null) throw stop(null)
                        step = { ...step, n: counts[i] }
                    }
                    // Magical Citadel of Endymion: its counters can pay for your card's, once per turn.
                    if (step.do === "uncounter" && step.from === "self" && step.n !== "any" && self) {
                        const row = self.zone === "monsters" ? mine.m1 : mine.st
                        const here = row && row[self.index] && (row[self.index].card || row[self.index])
                        const own = Number(here && here.counters) || 0
                        if (own >= step.n && counterLoan(mine, step.n, this.state.duel && this.state.duel.turn, copyKey(card)) != null) {
                            const i = await this.askChoice(card.name, `Remove ${step.n === 1 ? "the counter" : `${step.n} counters`} from which card?`, [card.name, "Magical Citadel of Endymion"])
                            if (i == null) throw stop(null)
                            if (i === 1) step = { ...step, loan: true }
                        }
                    }
                    const r = applyStep({ mine, theirs, step, picks: [], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                    if (step.do !== "needCounters") await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine
                    theirs = r.theirs
                    if (step.do === "uncounter") lastMoved = r.moved
                    if (step.do !== "needCounters") done.push(describeStep(step))
                    continue
                }
                if (step.do === "token") {
                    // Phantom Skyblaster: "any number of ... Tokens, up to the number of monsters you control".
                    if (step.upToCount) {
                        const free = [1, 2, 3, 4, 5].filter(i => vacant(mine.m1[i])).length
                        const most = Math.min(free, countOf(step.upToCount, { mine, theirs, self: self && self.card }))
                        if (most < 1) throw stop(`There's no room or nothing to count for ${card.name}.`)
                        const counts = Array.from({ length: most }, (_, i) => String(i + 1))
                        // Tricky Spell 4: "equal to the number of monsters your opponent controls", with nothing to choose.
                        const i = step.upToCount.exact ? most - 1 : counts.length === 1 ? 0 : await this.askChoice(card.name, `Special Summon how many ${step.token.name}s?`, counts)
                        if (i == null) throw stop(null)
                        step = { ...step, n: i + 1, upToCount: null }
                    }
                    let position = step.position
                    if (!position) position = await this.askPosition(step.token.name)
                    if (!position) throw stop(null)
                    const r = applyStep({ mine, theirs, step, picks: [], me, opponent: them, position, turn: this.state.duel && this.state.duel.turn, self: self && { ...self, card } })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine
                    theirs = r.theirs
                    lastMoved = r.moved
                    done.push(describeStep(step))
                    continue
                }
                // Kurivolt, Overlay Owl: a material of whichever Xyz Monster is chosen, on either side.
                if (step.do === "detach" && step.pick) {
                    const options = candidates({ mine, theirs, step, self, source: card })
                    if (!options.length) throw stop("No Xyz Monster there has a material to detach.")
                    const which = options.length === 1 ? [options[0].key] : await this.pickCards({ title: card.name, question: "Detach from which monster?", options, n: 1, upTo: false })
                    if (!which || !which.length) throw stop(null)
                    const from = options.find(o => o.key === which[0])
                    let materials = from.card.xyzMaterials || []
                    let taken = materials.map((_, i) => i).slice(0, step.n)
                    if (materials.length > step.n) {
                        const keys = await this.pickCards({ title: card.name, question: `Detach which material from ${from.card.name}?`, options: materials.map((c, i) => ({ key: `material:${i}`, card: c, side: from.side, zone: "materials", index: i })), n: step.n, upTo: false })
                        if (!keys || !keys.length) throw stop(null)
                        taken = keys.map(k => Number(k.split(":")[1]))
                    }
                    const r = detachFromChosen({ mine, theirs, side: from.side, index: from.index, taken })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine; theirs = r.theirs
                    lastPicks = [from]; lastMoved = taken.length
                    done.push(`Detach ${taken.map(i => materials[i].name).join(", ")} from ${from.card.name}`)
                    continue
                }
                if (step.do === "detach") {
                    // Xyz Energy: "Detach 1 Xyz Material you control": from which Xyz Monster of yours.
                    let at = self && self.zone === "monsters" ? self.index : null
                    if (step.from === "field") {
                        const own = (mine.m1 || []).map((z, index) => ({ c: z && z.card ? z.card : z, index })).filter(x => x.c && x.c.exists && (x.c.xyzMaterials || []).length >= step.n)
                        if (!own.length) throw stop(`You control no Xyz Monster with ${step.n === 1 ? "a material" : `${step.n} materials`} to detach.`)
                        if (own.length === 1) at = own[0].index
                        else {
                            const keys = await this.pickCards({ title: card.name, question: "Detach from which monster?", options: own.map(x => ({ key: `monsters:${x.index}`, card: x.c, side: "mine", zone: "monsters", index: x.index })), n: 1, upTo: false })
                            if (!keys) throw stop(null)
                            at = Number(keys[0].split(":")[1])
                        }
                    }
                    const slot = at != null ? mine.m1[at] : null
                    const here = slot && slot.card ? slot.card : slot
                    const own = (here && here.exists && here.xyzMaterials) || []
                    // Xyz Unit, Rising Sun Slash, Number 19: Freezadon and Xyz Override: what can go in place of a material.
                    const turnNow = this.state.duel ? this.state.duel.turn : null
                    const others = step.from === "field" ? [] : standIns({ mine, theirs, index: at, me, turn: turnNow })
                    const materials = [...own, ...others.map(u => u.card)]
                    if (materials.length < step.n) throw stop(`${card.name} doesn't have ${step.n === 1 ? "a material" : `${step.n} materials`} to detach.`)
                    let chosen = materials.map((_, i) => i).slice(0, step.n)
                    if (materials.length > step.n) {
                        // Number C9: "detach any number of Xyz Materials" (at least 1).
                        const options = materials.map((c, i) => ({ key: `material:${i}`, card: c, side: "mine", zone: i >= own.length && others[i - own.length].kind === "override" ? "hand" : "materials", index: i }))
                        const keys = await this.pickCards({ title: card.name, question: describeStep(step), options, n: step.anyNumber ? materials.length : step.n, upTo: !!step.anyNumber })
                        if (!keys || !keys.length) throw stop(null)
                        chosen = keys.map(k => Number(k.split(":")[1]))
                    }
                    const used = chosen.filter(i => i >= own.length).map(i => others[i - own.length])
                    const wrong = standInProblem(used)
                    if (wrong) throw stop(wrong)
                    const m1 = [...mine.m1]
                    m1[at] = { ...here, xyzMaterials: own.filter((_, i) => !chosen.includes(i)) }
                    const paidWith = useStandIns({ mine: { ...mine, m1, graveyard: [...mine.graveyard, ...chosen.filter(i => i < own.length).map(i => ({ ...own[i], exists: false, set: false, defensePosition: false }))] }, theirs, used, me, turn: turnNow })
                    await this.writeBoards(paidWith.mine, paidWith.theirs, { mine, theirs })
                    mine = paidWith.mine
                    theirs = paidWith.theirs
                    if (step.anyNumber) lastMoved = chosen.length
                    done.push(describeStep(step))
                    continue
                }
                // The Humble Sentry, The Stern Mystic, Golden Ladybug: cards of yours your opponent sees.
                if (step.do === "show") {
                    const sets = [...(mine.m1 || []), ...(mine.st || [])].map(z => z && z.card ? z.card : z).filter(c => c && c.exists && c.set)
                    const cards = step.what === "self" ? [card] : step.what === "set" ? sets : (mine.hand || []).filter(Boolean)
                    if (cards.length) await this.updateDuel(this.shownWrite(cards, `revealed for ${card.name}`))
                    if (step.what === "self") {
                        const r = applyStep({ mine, theirs, step, picks: [], self, me, opponent: them, turn: this.state.duel && this.state.duel.turn })
                        await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                        mine = r.mine
                    }
                    done.push(step.what === "set" && !cards.length ? "No face-down cards to reveal" : describeStep(step))
                    continue
                }
                // Fengsheng Mirror: "Look at your opponent's hand": shown to you only.
                if (step.do === "look" && step.setCards) {
                    const names = [...(step.setMonsters && theirs && theirs.m1 || []), ...((theirs && theirs.st) || [])].map(slot => slot && slot.card ? slot.card : slot).filter(c => c && c.exists && c.set).map(c => c.name)
                    await this.askChoice(card.name, names.length ? `Your opponent's ${step.setMonsters ? "face-down cards" : "Set Spells and Traps"}: ${names.join(", ")}.` : `Your opponent has no ${step.setMonsters ? "face-down cards" : "Set Spells or Traps"}.`, ["OK"])
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "look") {
                    const hand = (theirs && theirs.hand) || []
                    await this.askChoice(card.name, hand.length ? `Your opponent's hand: ${hand.map(c => c.name).join(", ")}.` : "Your opponent's hand is empty.", ["OK"])
                    done.push("Look at your opponent's hand")
                    continue
                }
                // Last Turn: the monster they Summoned attacks the one you chose; the End Phase decides the Duel (lastTurnResult).
                if (step.do === "lastTurn") {
                    const now = this.roomNow(), at = (b, test) => (b.m1 || []).findIndex(z => { const c = z && z.card ? z.card : z; return !!(c && c.exists && test(c)) })
                    const cardAt = (b, i) => { const z = b.m1[i]; return z && z.card ? z.card : z }
                    const from = at(now[this.state.thatBoard], c => !c.set), to = at(now[this.state.thisBoard], c => c.lastTurn)
                    const fields = { "duel.locks": [...((now.duel && now.duel.locks) || []), { by: me, turn: now.duel.turn, kind: "lastTurn", source: card.name }] }
                    if (from >= 0 && to >= 0) {
                        const a = cardAt(now[this.state.thatBoard], from), t = cardAt(now[this.state.thisBoard], to), targetName = t.set ? "a face-down monster" : t.name
                        fields["duel.pendingAttack"] = { by: them, status: "declared", noDamageStep: true, attackerIndex: from, attackerId: a.id, attackerName: a.name, attackerAtk: a.atk, targetIndex: to, targetId: t.id, targetName, modifiers: { noBattleDamage: true, noDamageAttacker: true } }
                        fields["duel.battle"] = { by: them, attacker: a.name, target: targetName }
                        fields["duel.attacks"] = [...(now.duel.attacks || []), from]
                    }
                    await this.updateDuel(fields)
                    done.push(describeStep(step))
                    continue
                }
                // Magician's Circle: your opponent does the same step with their own Deck, on their screen.
                if (step.do === "theirStep") {
                    const held = theirs.banishedZone.length + theirs.graveyard.length
                    await this.askOpponentChoice({ kind: "ownStep", n: 1, name: card.name, options: [step.step], text: describeStep(step.step), patient: step.patient, ...(step.theyMay ? { optional: true } : {}) })
                    mine = this.roomNow()[this.state.thisBoard]
                    theirs = this.roomNow()[this.state.thatBoard]
                    // Extra Gate: whether they had one (ifRoll: [0] is no).
                    if (step.tally) lastRoll = theirs.banishedZone.length + theirs.graveyard.length > held ? 1 : 0
                    done.push(describeStep(step))
                    continue
                }
                // Ectoplasmer, Unification: the turn player does this with their own cards.
                if (step.do === "turnPlayer") {
                    if (this.state.duel && this.state.duel.turnPlayer !== me) {
                        await this.askOpponentChoice({ kind: "ownStep", n: 1, name: card.name, options: step.steps, text: step.say })
                        mine = this.roomNow()[this.state.thisBoard]
                        theirs = this.roomNow()[this.state.thatBoard]
                        done.push(step.say)
                    } else steps.splice(stepIndex + 1, 0, ...step.steps)
                    continue
                }
                // Number 44, Dark Scheme, Battle Break: your opponent can pay, discard or reveal a card to stop the rest.
                if (step.do === "theyMayStop") {
                    const fits = (theirs.hand || []).filter(c => c && matchesFilter(c, step.filter || { kind: "card" }))
                    const able = step.act === "pay" ? (Number(theirs.lifePoints) || 0) > step.amount : fits.length > 0
                    const ways = step.act === "pay" ? [`Pay ${step.amount} LP`] : step.act === "discard" ? ["Discard 1 card"] : fits.map(c => `Reveal ${c.name}`)
                    const answer = able ? await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: [...ways, "Let it happen"], text: "You can stop its effect" }) : null
                    const way = answer && ways[answer.index]
                    mine = this.roomNow()[this.state.thisBoard]
                    theirs = this.roomNow()[this.state.thatBoard]
                    if (!way) { done.push("Your opponent didn't stop it"); continue }
                    if (step.act === "pay") {
                        const r = applyStep({ mine, theirs, step: { do: "lp", who: "opponent", amount: -step.amount }, picks: [], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                        await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                        mine = r.mine; theirs = r.theirs
                    }
                    // The discard goes next, and nothing after it.
                    steps.splice(stepIndex + 1, steps.length, ...(step.act === "discard" ? [{ do: "move", pick: { from: ["hand"], side: "theirs", filter: { kind: "card" }, n: 1, all: false, upTo: false, theirChoice: true }, to: "graveyard", discard: true }] : []))
                    done.push(`Your opponent stopped it (${way})`)
                    continue
                }
                // Dark Coffin: your opponent chooses which of these happens.
                // Deals and guesses with your opponent: what comes of them is carried out by ordinary steps.
                if (step.do === "parley") {
                    const hand = mine.hand || [], isM = c => /Monster/.test((c && c.type) || "")
                    const the = (from, side, cards) => ({ from: [from], side, filter: { uidsIn: cards }, n: cards.length, all: true, upTo: false })
                    const toGrave = (side, cards, more = {}) => ({ do: "move", pick: the("hand", side, cards), to: "graveyard", say: `${cards.map(c => c.name).join(", ")} to the graveyard`, ...more })
                    const fromHand = async (question, list, n = 1) => {
                        const options = list.map(c => ({ key: `mine:hand:${hand.indexOf(c)}`, card: c, side: "mine", zone: "hand", index: hand.indexOf(c) }))
                        const keys = await this.pickCards({ title: card.name, question, options, n, upTo: false })
                        if (!keys) throw stop(null)
                        return options.filter(o => keys.includes(o.key)).map(o => o.card)
                    }
                    const next = []
                    if (step.mode === "handshake") {
                        const shown = hand.some(c => c && c.name === "Unity") && (await this.askChoice(card.name, "Show \"Unity\" in your hand? Then your opponent must accept.", ["Show Unity", "Don't Show It"])) === 0
                        const answer = shown ? { index: 0 } : await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: ["Shake hands", "Refuse"], text: "They offer you a handshake: if you accept, each player's LP become half of both players' LP together" })
                        const yes = !!answer && answer.index === 0
                        const half = Math.ceil(((Number(mine.lifePoints) || 0) + (Number(theirs.lifePoints) || 0)) / 2)
                        if (yes) for (const who of ["me", "opponent"]) next.push({ do: "lp", who, become: half, say: `${who === "me" ? "Your" : "Your opponent's"} LP become ${half}` })
                        done.push(shown ? "Unity was shown, so the handshake is accepted" : yes ? `${them} accepted the handshake` : `${them} refused the handshake`)
                    }
                    if (step.mode === "ante") {
                        const others = (theirs.hand || []).filter(Boolean)
                        if (!hand.length || !others.length) throw stop("Each player needs a card in their hand.")
                        const [own] = await fromHand("Reveal which card?", hand)
                        const answer = await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: others.map(c => c.name), text: "Reveal 1 card from your hand; the lower Level goes to the graveyard and its player takes 1000 damage" })
                        const foe = others[answer && others[answer.index] ? answer.index : Math.floor(Math.random() * others.length)]
                        const [a, b] = [own, foe].map(c => isM(c) ? Number(c.level) || 0 : 0)
                        done.push(`${me} revealed ${own.name} (Level ${a}) and ${them} revealed ${foe.name} (Level ${b})`)
                        if (a !== b) next.push(toGrave(a < b ? "mine" : "theirs", [a < b ? own : foe]), { do: "lp", who: a < b ? "me" : "opponent", amount: -1000 })
                    }
                    if (step.mode === "question") {
                        const it = (mine.graveyard || []).find(isM)
                        if (!it) throw stop("There's no monster in your graveyard.")
                        const answer = await this.askOpponentChoice({ kind: "name", n: 1, name: card.name, options: [], text: `Name the first monster at the bottom of ${me}'s graveyard, without looking.` })
                        const said = String((answer && answer.name) || "").trim(), right = said.toLowerCase() === it.name.toLowerCase()
                        done.push(`${them} said ${said || "nothing"}; it is ${it.name}`)
                        next.push({ do: "move", pick: the("graveyard", "mine", [it]), to: right ? "banished" : "field", say: `${right ? "Banish" : "Special Summon"} ${it.name}`, ...(right ? {} : { position: null }) })
                    }
                    if (step.mode === "chosen") {
                        const monsters = hand.filter(isM), rest = hand.filter(c => c && !isM(c))
                        if (!monsters.length || rest.length < 2) throw stop("You need 1 Monster Card and 2 other cards in your hand.")
                        const three = [...await fromHand("Select 1 Monster Card", monsters), ...await fromHand("Select 2 non-Monster Cards", rest, 2)]
                        const got = three[Math.floor(Math.random() * 3)]
                        done.push(`${got.name} was picked at random from ${three.map(c => c.name).join(", ")}`)
                        if (isM(got)) next.push({ do: "move", pick: the("hand", "mine", [got]), to: "field", position: null, say: `Special Summon ${got.name}` }, toGrave("mine", three.slice(1)))
                        else next.push(toGrave("mine", three))
                    }
                    if (step.mode === "soul") {
                        if (!hand.length) throw stop("You need at least 1 card in your hand to discard.")
                        const top = (((await this.deckOp("get", { order: "draw" })) || {}).drawOrder || []).slice(0, 8)
                        const first = top.findIndex(c => !isM(c)), run = first < 0 ? top.length : first
                        done.push(`Excavate ${top.slice(0, run + 1).map(c => c.name).join(", ") || "nothing"}`)
                        next.push(toGrave("mine", hand, { discard: true }))
                        if (run) next.push({ do: "mill", n: run }, { do: "lp", who: "opponent", amount: -500 * run })
                    }
                    steps.splice(stepIndex + 1, 0, ...next)
                    continue
                }
                // DNA Checkup: 2 Attributes declared by your opponent, against the monster just chosen.
                if (step.do === "theyDeclare") {
                    const it = lastPicks[0] && lastPicks[0].card, all = ["DARK", "LIGHT", "EARTH", "WATER", "FIRE", "WIND", "DIVINE"], said = []
                    while (said.length < 2) {
                        const left = all.filter(a => !said.includes(a))
                        const answer = await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: left, text: said.length ? `You declared ${said[0]}. Declare another Attribute` : "Declare an Attribute (1 of 2)" })
                        said.push(left[answer && answer.index != null ? answer.index : Math.floor(Math.random() * left.length)])
                    }
                    lastRoll = it && said.includes(it.attribute) ? 1 : 0
                    done.push(`${them} declared ${said.join(" and ")}; the monster is ${it ? `${it.name} (${it.attribute})` : "gone"}`)
                    continue
                }
                if (step.do === "theyChoose") {
                    const can = step.steps.map((s, i) => i).filter(i => !step.steps[i].pick || candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: step.steps[i], self, source: card }).length)
                    if (!can.length) { done.push("Nothing your opponent can do"); continue }
                    const answer = can.length === 1 ? { index: 0 } : await this.askOpponentChoice({ kind: "option", n: 1, name: card.name, options: can.map(i => step.options[i]), text: "Choose which happens" })
                    mine = this.roomNow()[this.state.thisBoard]
                    theirs = this.roomNow()[this.state.thatBoard]
                    steps.splice(stepIndex + 1, 0, step.steps[can[(answer && answer.index) || 0]])
                    continue
                }
                // Reversal Quiz: both players' LP change places.
                if (step.do === "swapLp") {
                    const own = Number(mine.lifePoints) || 0, foe = Number(theirs.lifePoints) || 0
                    steps.splice(stepIndex + 1, 0, { do: "lp", who: "me", amount: 0, become: foe, say: `Your LP become ${foe}` }, { do: "lp", who: "opponent", amount: 0, become: own, say: `Your opponent's LP become ${own}` })
                    continue
                }
                // Number 7: Lucky Straight: you choose which of these happens, among those that can.
                if (step.do === "iChoose") {
                    const can = step.steps.map((s, i) => i).filter(i => !step.steps[i][0].pick || candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: withCount(step.steps[i][0], mine, [], 0, null, { theirs, self }), self, source: card }).length)
                    if (!can.length) continue
                    // Gravekeeper's Oracle: any of them, up to a number, carried out in the order written.
                    if (step.upTo != null) {
                        const chosen = []
                        while (chosen.length < step.upTo && chosen.length < can.length) {
                            const open = can.filter(k => !chosen.includes(k))
                            const j = await this.askChoice(card.name, `Choose an effect (${chosen.length + 1} of up to ${Math.min(step.upTo, can.length)}):`, [...open.map(k => step.options[k]), chosen.length ? "That's All" : "None"])
                            if (j == null || j < 0 || j >= open.length) break
                            chosen.push(open[j])
                        }
                        steps.splice(stepIndex + 1, 0, ...chosen.sort((a, b) => a - b).flatMap(k => step.steps[k]))
                        continue
                    }
                    const i = can.length === 1 ? 0 : await this.askChoice(card.name, "Choose which happens:", can.map(k => step.options[k]))
                    if (i == null) throw stop(null)
                    steps.splice(stepIndex + 1, 0, ...step.steps[can[i]])
                    continue
                }
                // Spellbook of the Master: the effect of the Spell just chosen, as this card's.
                if (step.do === "copyChosen") {
                    const from = lastPicks[0] && lastPicks[0].card
                    const copied = copyableEffects(from, step.ofMonster ? "monsters" : "spelltraps").filter(e => !step.ofMonster || !(needsProblem(e, this.state[this.state.thisBoard]) || boardNeedsProblem(e, mine, theirs, card)))
                    // Majestic Star Dragon: you can use 1 of the negated monster's effects, now or later this turn, or none.
                    const keepForLater = async (monster) => {
                        const at = (self && self.index), here = at != null && mine.m1[at] && (mine.m1[at].card || mine.m1[at])
                        if (!here || !here.exists || !sameCopy(here, card)) return
                        const m1 = [...mine.m1], { name, type, race, attribute, level, desc, frameType, id } = monster
                        m1[at] = { ...here, borrowed: { name, type, race, attribute, level, desc, frameType, id }, borrowedTurn: this.state.duel && this.state.duel.turn }
                        const after = { ...mine, m1 }
                        await this.writeBoards(after, theirs, { mine, theirs })
                        mine = after
                        done.push(`${name}'s effects can be used from ${card.name} this turn`)
                    }
                    if (step.ofMonster) {
                        if (!copied.length) {
                            if (from && copyableEffects(from, "monsters").length) await keepForLater(from)
                            else done.push(`${from ? from.name : "That monster"} has no effect this card can use now`)
                            continue
                        }
                        const i = await this.askChoice(card.name, `Use 1 of ${from.name}'s effects as this card's?`, [...copied.map(e => e.steps.map(st => describeStep(st)).join(", then ")), "Choose Later This Turn", "Don't Use One"])
                        // Kept on this card (card.borrowed): offered with its own effects until the turn ends.
                        if (i != null && i === copied.length) { await keepForLater(from); continue }
                        if (i == null || !copied[i]) continue
                        steps.splice(stepIndex + 1, 0, ...copied[i].steps)
                        done.push(`Use ${from.name}'s effect`)
                        continue
                    }
                    if (!copied.length) throw stop(`${from ? from.name : "That card"} has no effect the app can carry out for this card.`)
                    let which = 0
                    if (copied.length > 1) {
                        which = await this.askChoice(card.name, `Use which effect of ${from.name}?`, copied.map(e => e.steps.map(st => describeStep(st)).join(", then ")))
                        if (which == null || !copied[which]) throw stop(null)
                    }
                    const need = needsProblem(copied[which], this.state[this.state.thisBoard]) || boardNeedsProblem(copied[which], mine, theirs, card)
                    if (need) throw stop(need)
                    // Trap of Darkness: what that Trap costs isn't paid, and the Trap is banished after it.
                    steps.splice(stepIndex + 1, 0, ...(step.thenBanish ? [...copied[which].steps.filter(st => !st.cost), { do: "move", to: "banished", pick: { from: ["graveyard"], side: "mine", filter: { ids: [copyKey(from)] }, n: 1, all: true }, say: `Banish ${from.name}` }] : step.noCost ? copied[which].steps.filter(st => !st.cost) : copied[which].steps))
                    done.push(`Its effect becomes ${from.name}'s`)
                    continue
                }
                // Gilford the Legend: as many Equip Spells as possible, among any of your Warriors: asked again for
                // another monster while there's an Equip Spell and a free zone left.
                if (step.do === "choose" && step.ifEquips) {
                    const next = steps[stepIndex + 1]
                    const left = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: next, self, source: card }).length
                    if (!left || lastMoved === 0 || ![1, 2, 3, 4, 5].some(i => vacant((mine.st || [])[i]))) { steps.splice(stepIndex + 1, 1); continue }
                }
                if (step.do === "equipTo" && step.spread) steps.splice(stepIndex + 1, 0, { ...prev, ifEquips: true }, { ...step })
                if (step.do === "choose") {
                    const options = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step, self, source: card })
                    if (!options.length && step.addPicks && step.optional) continue
                    if (!options.length) throw stop(`There's nothing for "${describeStep(step)}".`)
                    // High Priestess of Prophecy: "reveal 3 "Spellbook" Spells in your hand".
                    // Artifacts Unleashed, Morphtronic Mix-up: "target 2".
                    const many = step.pick.n || 1
                    if (options.length < many && !step.pick.upTo) throw stop(`You need ${many} cards for "${describeStep(step)}"; you have ${options.length}.`)
                    const keys = step.pick.battled || step.pick.battling ? options.map(o => o.key) : await this.pickCards({ title: card.name, question: describeStep(step), options, n: step.pick.upTo ? step.pick.n : many, upTo: !!step.pick.upTo })
                    if (!keys) throw stop(null)
                    lastPicks = [...(step.addPicks ? lastPicks : []), ...options.filter(o => keys.includes(o.key))]
                    if (step.pick.target) lastTargets = lastPicks
                    if (step.saysLevel && lastPicks[0]) declared = { level: levelOf(lastPicks[0].card) } // Monster Slots
                    // Safe Zone, Battle-Scarred: this card is tied to the monster chosen (it leaves with it).
                    const tied = step.tie ? tieCard(mine, self, card, lastPicks[0], lastPicks[0] && lastPicks[0].side === "mine" ? this.state.thisBoard : this.state.thatBoard) : mine
                    if (tied !== mine) { await this.writeBoards(tied, theirs, { mine, theirs }); mine = tied }
                    // "reveal 1 ... in your hand": your opponent sees it.
                    const revealed = step.reveal ? lastPicks.filter(p => p.side === "mine" && p.zone === "hand").map(p => p.card) : []
                    if (revealed.length) await this.updateDuel(this.shownWrite(revealed, `revealed for ${card.name}`))
                    done.push(`${step.reveal ? "Reveal" : "Choose"} ${lastPicks.map(p => p.card.name).join(", ")}`)
                    continue
                }
                // Dimension Fortress Weapon: nothing goes from the Deck to the graveyard.
                if ((step.do === "mill" || step.do === "millTheirs") && step.to !== "banished" && upOnField(mine, theirs, "Dimension Fortress Weapon")) {
                    lastMoved = 0
                    lastPicks = []
                    done.push("nothing sent from the Deck (Dimension Fortress Weapon)")
                    continue
                }
                if (step.do === "mill") {
                    let count = step.n * times(step)
                    // Card Trooper: "choose a number from 1 to 3" (step.choose).
                    if (step.choose) {
                        const most = Math.min(count, Number(mine.deckCount) || count)
                        const i = await this.askChoice(card.name, "Send how many cards from the top of your Deck to the graveyard?", Array.from({ length: most }, (_, k) => String(k + 1)))
                        if (i == null) throw stop(null)
                        count = i + 1
                    }
                    const had = mine.graveyard.length
                    // Necroface: "banishes 5 cards from the top of their Deck".
                    if (step.to === "banished") {
                        const r = await this.deckOp("mill", { count, banish: true, by: { name: card.name, type: card.type, race: card.race } })
                        mine = { ...mine, banishedZone: r.banishedZone }
                        lastMoved = r.milled
                        done.push(describeStep(step))
                        continue
                    }
                    const r = await this.deckOp("mill", { count, by: { name: card.name, type: card.type, race: card.race } })
                    mine = { ...mine, graveyard: r.graveyard }
                    // "if any "Lightsworn" monsters were sent by this effect" (Raiden): the cards sent.
                    lastPicks = r.graveyard.slice(had).map((c, k) => ({ key: `mine:graveyard:${c.id}:${had + k}`, card: c, side: "mine", zone: "graveyard", index: had + k }))
                    lastMoved = lastPicks.length
                    done.push(describeStep(step))
                    continue
                }
                // Revival Jam: marked in the graveyard; the server brings it back in your next Standby Phase.
                if (step.do === "comeBack") {
                    const r = applyStep({ mine, theirs, step, picks: [], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                    if (r.moved) await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine
                    done.push(describeStep(step))
                    continue
                }
                // Coin tosses and dice (Time Wizard, Barrel Dragon): tossed here and logged; a miss ends it.
                if (step.do === "coin" || step.do === "die") {
                    // Lucky Chance: "if a monster effect is activated that tosses a coin once: Call heads or tails" (top-rules.js draws).
                    const lucky = step.do === "coin" && step.times === 1 && /Monster/.test(card.type || "") && steps.filter(st => st.do === "coin").length === 1
                        && [[me, mine], [them, theirs]].filter(([, b]) => (b.st || []).some(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && c.name === "Lucky Chance" }))
                    const calls = {}
                    for (const [who] of lucky || []) calls[who] = who === me ? ((await this.askChoice("Lucky Chance", `Call the coin toss for ${card.name}:`, ["Heads", "Tails"])) === 1 ? "Tails" : "Heads") : (Math.random() < 0.5 ? "Heads" : "Tails")
                    // Light Barrier: an "Arcana Force" monster's effect is chosen, without a coin.
                    if (step.do === "coin" && effect.trigger === "summoned" && picksArcana(card, mine)) {
                        const side = (await this.askChoice("Light Barrier", `Choose which effect ${card.name} gets:`, ["Heads", "Tails"])) === 1 ? "Tails" : "Heads"
                        done.push(`Chose ${side.toLowerCase()} (Light Barrier)`)
                        coinWon = side === "Heads"
                        lastMoved = coinWon ? 1 : 0
                        if (!coinWon && !step.wrong) break
                        continue
                    }
                    let toss = tossFor(step)
                    // Second Coin Toss: once per turn, the toss can be done again.
                    const again = step.do === "coin" && ["st"].flatMap(row => [mine, theirs].flatMap(b => (b[row] || []).map(z => (z && z.card ? z.card : z)))).find(c => c && c.exists && !c.set && !c.negated && c.name === "Second Coin Toss")
                    const redone = this.state.duel && (this.state.duel.used || []).some(u => u && u.key === `secondToss:${me}` && u.turn === this.state.duel.turn)
                    if (again && !redone && (await this.askChoice("Second Coin Toss", `The toss came up ${toss.result}. Toss again?`, ["Toss Again", "Keep It"])) === 0) {
                        await this.updateDuel({ "duel.used": [...((this.state.duel || {}).used || []), { by: me, key: `secondToss:${me}`, turn: this.state.duel.turn }] }).catch(() => { })
                        done.push(`${describeStep({ ...step, result: toss.result })}, then toss again (Second Coin Toss)`)
                        toss = tossFor(step)
                    }
                    // Dice Re-Roll: once this turn, the player who activated it can have the dice rolled again.
                    for (const who of step.do === "die" ? [me, them] : []) {
                        const d = this.roomNow().duel || {}
                        const mark = (d.locks || []).find(l => l && l.kind === "reRoll" && l.by === who && l.turn === d.turn)
                        if (!mark) continue
                        const ask = `${card.name}: ${toss.result}. Roll again?`
                        const again = who === me ? (await this.askChoice("Dice Re-Roll", ask, ["Roll Again", "Keep It"])) === 0
                            : ((await this.askOpponentChoice({ kind: "option", n: 1, name: "Dice Re-Roll", options: ["Roll Again", "Keep It"], text: ask })) || {}).index === 0
                        if (!again) continue
                        await this.updateDuel({ "duel.locks": ((this.roomNow().duel || {}).locks || []).filter(l => !(l && l.kind === "reRoll" && l.by === who)) }).catch(() => { })
                        done.push(`${describeStep({ ...step, result: toss.result })}, then roll again (Dice Re-Roll)`)
                        toss = tossFor(step)
                    }
                    done.push(describeStep({ ...step, result: toss.result }))
                    if (lucky && lucky.length) this.luckyToss = { at: Date.now(), source: card.name, face: toss.result, calls }
                    coinWon = toss.ok
                    // Gatling Dragon, Blind Destruction: the heads or the face are the next step's count.
                    lastMoved = toss.count
                    if (Array.isArray(toss.count)) faces = toss.count
                    if (toss.roll) lastRoll = toss.roll
                    if (toss.faces != null) lastRoll = toss.faces
                    if (!toss.ok && !step.wrong) break
                    continue
                }
                if (step.do === "draw") {
                    const draws = step.n * times(step)
                    // In one request: one draw of several cards (Solemn Wishes counts it once).
                    if (draws > 0) {
                        const r = await this.deckOp("draw", { reason: "effect", count: draws })
                        if (!r || r.drawn < draws) throw stop("Your Deck has no cards left to draw.")
                        mine = { ...mine, hand: r.hand, graveyard: r.graveyard }
                        // "Draw 1 card and show it, then if it was a monster, ..." (Coach King Giantrainer).
                        // Kuraz, Absorbing Jar: the other player's draw after this one counts the cards destroyed.
                        if (!(steps[stepIndex + 1] || {}).drawOfSide) lastPicks = r.hand.slice(-r.drawn).map((c, k) => ({ key: `mine:hand:${c.id}:${r.hand.length - r.drawn + k}`, card: c, side: "mine", zone: "hand", index: r.hand.length - r.drawn + k }))
                        lastTargets = []
                        if (step.show) await this.askChoice(card.name, `You drew ${lastPicks.map(p => p.card.name).join(", ")}, and show it.`, ["OK"])
                    }
                    done.push(describeStep(step))
                    continue
                }
                // "Your opponent draws 1 card": the server draws from their Deck (special-effects.js).
                if (step.do === "drawTheirs") {
                    const handBefore = (theirs.hand || []).length
                    await this.deckOp("special", { name: card.name, id: card.id, draw: step.n * times(step) })
                    await this.waitForRoom(st => (st[st.thatBoard].hand || []).length !== handBefore, 3000)
                    theirs = this.state[this.state.thatBoard]
                    // Hiro's Shadow Scout: "Both players look at the cards."
                    lastPicks = (theirs.hand || []).slice(handBefore).map((c, k) => ({ key: `theirs:hand:${c.id}:${handBefore + k}`, card: c, side: "theirs", zone: "hand", index: handBefore + k }))
                    lastTargets = []
                    done.push(describeStep(step))
                    continue
                }
                // Don Zaloog: the server mills the opponent's Deck (server/src/special-effects.js).
                if (step.do === "millTheirs") {
                    const hadTheirs = (theirs.graveyard || []).length
                    await this.deckOp("special", { name: card.name, id: card.id, mill: step.n * times(step), ...(step.to === "banished" ? { banish: true } : {}) })
                    await this.waitForRoom(st => (st[st.thatBoard].graveyard || []).length !== (theirs.graveyard || []).length, 3000)
                    theirs = this.state[this.state.thatBoard]
                    // Digvorzhak: "if any monsters were sent to the GY by this effect": the cards sent.
                    const next = steps[stepIndex + 1]
                    if (next && next.pick && next.pick.countLast) lastPicks = (theirs.graveyard || []).slice(hadTheirs).map((c, k) => ({ key: `theirs:graveyard:${c.id}:${hadTheirs + k}`, card: c, side: "theirs", zone: "graveyard", index: hadTheirs + k }))
                    done.push(describeStep(step))
                    continue
                }
                // Krebons, Battle Fader: the attack being declared stops; the Battle Phase ends.
                if (step.do === "toEndPhase") {
                    await this.updateDuel({ "duel.pendingAttack": null, "duel.phase": "end" })
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "negateAttack" || step.do === "endBattle") {
                    const duelNow = this.state.duel
                    const fields = {}
                    if (step.do === "negateAttack" && duelNow && duelNow.pendingAttack) {
                        fields["duel.pendingAttack"] = null
                        fields["duel.event"] = { by: me, kind: "stopped" }
                    }
                    if (step.do === "endBattle" && duelNow && duelNow.phase === "battle") {
                        fields["duel.pendingAttack"] = null
                        fields["duel.phase"] = "main2"
                    }
                    if (Object.keys(fields).length) await this.updateDuel(fields)
                    done.push(describeStep(step))
                    continue
                }
                // Used during damage calculation: this battle's result ("you take no battle damage
                // from that battle": duel.pendingAttack.modifiers).
                if (step.do === "battleMod") {
                    const w = battleModWrite(this.roomNow().duel, step.mod, me, step.revives ? { afterBattle: { name: card.name, id: card.id, user: me, chosen: lastPicks.map(p => copyKey(p.card)) } } : step.summons ? { afterBattle: { name: card.name, id: card.id, user: me } } : {})
                    if (w) await this.updateDuel(w)
                    done.push(describeStep(step))
                    continue
                }
                // Escalation of the Monarchs: "Immediately after this effect resolves, Tribute Summon 1 monster".
                // Harpie Dancer, Gemini Summoner (step.normal): Normal Summon 1 that fits, with Tributes only if it needs them.
                if (step.do === "tributeNow") {
                    const room = this.roomNow(), zoneOf = () => [1, 2, 3, 4, 5].find(i => vacant((mine.m1 || [])[i])), bodies = (mine.m1 || []).filter(z => { const c = z && z.card ? z.card : z; return c && c.exists }).length
                    const needs = (c) => Math.max(0, tributesNeeded(c) - fewerTributes(room, c, this.state.thisBoard))
                    const options = (mine.hand || []).map((c, i) => ({ key: `mine:hand:${c && c.id}:${i}`, card: c, side: "mine", zone: "hand", index: i })).filter(o => {
                        if (!o.card || !/Monster/.test(o.card.type || "") || (step.filter && !matchesFilter(o.card, step.filter))) return false
                        const need = needs(o.card)
                        if (need ? need > bodies : !step.normal || !zoneOf()) return false
                        return !summonProblems(o.card, { how: "normal", from: "hand", boards: [mine, theirs], duel: { ...this.state.duel, turnPlayer: me, phase: "main1" }, username: me }).length
                    })
                    if (!options.length && step.normal && done.length) { done.push("no monster that can be Normal Summoned"); continue }
                    if (!options.length) throw stop(step.normal ? "You have no monster in your hand that you can Normal Summon now." : "You have no monster in your hand that you can Tribute Summon now.")
                    const keys = await this.pickCards({ title: card.name, question: step.normal ? `${describeStep(step)}:` : "Tribute Summon which monster?", options, n: 1, upTo: false })
                    if (!keys || !keys.length) { if (step.normal && !step.setToo) { lastMoved = 0; continue } throw stop(null) }
                    const chosen = options.find(o => keys.includes(o.key)).card
                    const set = !!step.setToo && (await this.askChoice(chosen.name, "Summon it or Set it?", ["Normal Summon", "Set"])) === 1
                    if (needs(chosen)) {
                        // The card may have only just come back to the hand.
                        for (let i = 0; i < 30 && !(this.state[this.state.thisBoard].hand || []).some(c => c && sameCopy(c, chosen)); i++) await new Promise(r => setTimeout(r, 100))
                        this.beginTributeSummon(chosen, zoneOf() || 1, set, true)
                    } else {
                        const up = set && setsFaceUp(room), zone = zoneOf()
                        const changed = { ...mine, hand: mine.hand.filter(c => !(c && sameCopy(c, chosen))), m1: mine.m1.map((z, i) => (i === zone ? { ...chosen, exists: true, set: set && !up, defensePosition: set, user: chosen.user || me } : z)) }
                        await this.writeBoards(changed, theirs, { mine, theirs })
                        mine = changed
                        lastMoved = 1
                    }
                    done.push(set ? "Set 1 monster" : `${step.normal ? "Normal" : "Tribute"} Summon ${chosen.name}`)
                    continue
                }
                // Swap Frog: one more Normal Summon this turn, of a "Frog" monster.
                if (step.do === "atEnd") {
                    // Limiter Removal, Book of Eclipse: done by the server at this turn's End Phase.
                    const duelNow = this.state.duel
                    const ids = lastPicks.map(p => p && copyKey(p.card)).filter(id => id != null)
                    if (duelNow) await this.updateDuel({ "duel.atEnd": [...(duelNow.atEnd || []).filter(x => x && x.turn >= duelNow.turn), { user: me, turn: duelNow.turn, kind: step.kind, ids, source: card.name, ...(step.name ? { name: step.name, amount: step.amount, from: (((duelNow.normalNames || {}).turn === duelNow.turn && duelNow.normalNames[me]) || []).length } : {}) }] })
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "lockOpponent") {
                    const duelNow = this.state.duel
                    const opponent = this.state.opponentData && this.state.opponentData.username
                    if (duelNow && opponent) await this.updateDuel({ "duel.locks": [...(duelNow.locks || []).filter(l => l && l.turn >= duelNow.turn), opponentLock(duelNow, step, { opponent, source: card.name })] })
                    done.push(describeStep(step))
                    continue
                }
                // Different Dimension Capsule, Viser Des: finished by the server in a later Standby Phase
                // (server/shared/later.js), with the cards just chosen or this card.
                if (step.do === "later") {
                    const duelNow = this.state.duel
                    const ids = laterIds(step, card, lastPicks)
                    if (duelNow && ids.length) await this.updateDuel({ "duel.later": [...(duelNow.later || []).filter(x => x && x.turn >= duelNow.turn), laterEntry(duelNow, { ...step, gainId: copyKey(card), ...(step.kind === "writ" ? { named: lastPicks[0] && lastPicks[0].card.name } : {}) }, { me, ids, source: card.name })] })
                    done.push(describeStep(step))
                    continue
                }
                // Waboku: a lock on yourself this turn (no battle damage, or not destroyed by battle).
                if (step.do === "lockSelf") {
                    const duelNow = this.state.duel
                    if (duelNow) await this.updateDuel({ "duel.locks": [...(duelNow.locks || []).filter(l => l && l.turn >= duelNow.turn), selfLock(duelNow, step, { me, source: card.name })] })
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "skipDraw") {
                    const duelNow = this.state.duel
                    if (duelNow) await this.updateDuel({ "duel.skipDraws": (step.theirs ? skipNextDraw(duelNow, this.state.opponentData && this.state.opponentData.username, me) : skipNextDraw(duelNow, me)).skipDraws })
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "bonusNormal") {
                    const duelNow = this.state.duel
                    if (duelNow) await this.updateDuel({ "duel.bonusNormal": { user: me, turn: duelNow.turn, name: step.name, ...(step.except ? { except: step.except } : {}), ...(step.attribute ? { attribute: step.attribute } : {}), ...(step.race ? { race: step.race } : {}), ...(step.level ? { level: step.level } : {}), ...(step.normal ? { normal: true } : {}), times: (step.times || 1) + (step.many && duelNow.bonusNormal && duelNow.bonusNormal.turn === duelNow.turn && duelNow.bonusNormal.user === me ? duelNow.bonusNormal.times || 1 : 0) } })
                    done.push(describeStep(step))
                    continue
                }
                if (step.do === "lp") {
                    let side = step.who === "me" ? "mine" : "theirs"
                    // "Your opponent takes the damage instead": yours, if this step is damage to them.
                    const reflected = reflect > 0 && side === "theirs" && !step.cost && step.amount !== "half" && step.amount !== "toLeave" && (step.equalTo || step.ofAll ? step.sign < 0 : step.amount < 0)
                    if (reflected) side = "mine"
                    const board = side === "mine" ? mine : theirs
                    const lp = Number(board.lifePoints) || 0
                    // Brain Research Lab: a Psychic Counter on it instead of the Life Points a Psychic monster's effect costs.
                    const labAt = step.cost && side === "mine" && step.amount && self && self.zone === "monsters" && (self.card || card).race === "Psychic"
                        ? (mine.st || []).findIndex(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && c.name === "Brain Research Lab" }) : -1
                    if (labAt >= 0 && (await this.askChoice("Brain Research Lab", `Place 1 Psychic Counter on it instead of paying Life Points for ${card.name}?`, ["Place a Counter", "Pay Life Points"])) === 0) {
                        const lab = mine.st[labAt].card || mine.st[labAt]
                        const changed = { ...mine, st: mine.st.map((z, i) => (i === labAt ? withCounters(lab, (Number(lab.counters) || 0) + 1, "Psychic") : z)) }
                        await this.writeBoards(changed, theirs, { mine, theirs })
                        mine = changed
                        done.push("Placed 1 Psychic Counter on Brain Research Lab instead of paying Life Points")
                        continue
                    }
                    if (step.amount === "toLeave") {
                        // The Winged Dragon of Ra: pay down to step.keep; the card gains what was paid.
                        const paid = Math.max(0, lp - step.keep)
                        let changed = { ...mine, lifePoints: Math.min(lp, step.keep) }
                        if (step.gainSelf && self && self.card) changed = { ...changed, m1: (changed.m1 || []).map((c) => (c && sameCopy(c, self.card) ? { ...c, gained: { atk: Number((c.gained || {}).atk || 0) + paid, def: Number((c.gained || {}).def || 0) + paid } } : c)) }
                        await this.writeBoards(changed, theirs, { mine, theirs })
                        mine = changed
                        done.push(`Paid ${paid} LP`)
                        continue
                    }
                    let amount = step.amount === "half" ? 0 : step.amount * times(step)
                    if (step.ofAll) {
                        // Time Wizard: the total ATK of the cards the last step destroyed.
                        const total = lastPicks.reduce((sum, p) => sum + (Number(p.card && p.card.atk) || 0), 0)
                        amount = step.sign * (step.half ? Math.floor(total / 2) : total)
                    } else if (step.equalTo) {
                        // "equal to this card's original ATK" (Number C101): the card itself.
                        const from = step.ofSelf ? self && self.card : lastPicks[0] && lastPicks[0].card
                        if (!from) throw stop("There's no chosen card to take the amount from.")
                        const value = Number(from[step.equalTo]) || 0
                        amount = step.sign * (step.half ? Math.floor(value / 2) : value)
                    }
                    if (reflected) amount *= reflect
                    const absorbed = absorb && side === "theirs" && !step.cost && amount < 0
                    if (absorbed) amount = -amount
                    if (stopped && !step.cost && amount < 0 && (stopped === "void" || side === "theirs")) {
                        done.push("The damage becomes 0")
                        continue
                    }
                    amount = lpChange(amount, side, { mine, theirs })
                    const next = step.amount === "half" ? Math.ceil(lp / 2) : Math.max(0, lp + amount)
                    const changed = step.cost && side === "mine" ? notePaid({ ...board, lifePoints: next }, lp - next, this.state.duel && this.state.duel.turn) : { ...board, lifePoints: next }
                    await this.writeBoards(side === "mine" ? changed : mine, side === "mine" ? theirs : changed, { mine, theirs })
                    if (side === "mine") mine = changed; else theirs = changed
                    done.push(absorbed ? `Your opponent gains ${amount} LP instead` : reflected ? `Take ${Math.abs(amount)} damage instead of the opponent` : describeStep(step))
                    continue
                }
                // Jam Defender, Shift, Crystal Beast Amber Mammoth: the attack goes to another monster of
                // yours; Astral Barrier: to you directly (duel.pendingAttack's target).
                if (step.do === "redirectAttack") {
                    const pa = this.roomNow().duel && this.roomNow().duel.pendingAttack
                    if (!pa || pa.by === me) throw stop("There's no attack to redirect right now.")
                    let to = null
                    if (!step.direct) {
                        const options = step.self
                            ? (mine.m1 || []).map((z, index) => ({ card: z && z.card ? z.card : z, index })).filter(o => o.card && o.card.exists && sameCopy(o.card, card))
                            : candidates({ mine, theirs, step, self, source: card }).filter(o => o.index !== pa.targetIndex)
                        if (!options.length) throw stop("You have no other monster it could attack.")
                        const keys = options.length === 1 ? null : await this.pickCards({ title: card.name, question: "Which monster does the attack go to?", options, n: 1, upTo: false })
                        if (options.length > 1 && !keys) throw stop(null)
                        to = keys ? options.find(o => keys.includes(o.key)) : options[0]
                    }
                    await this.updateDuel(redirectWrite(pa, to))
                    done.push(to ? `The attack goes to ${to.card.set ? "a face-down monster" : to.card.name}` : "The attack becomes a direct attack")
                    continue
                }
                // A step on this card alone, with nothing to pick ("This card can't attack this turn").
                if (!step.pick) {
                    const r = applyStep({ mine, theirs, step, picks: [], me, opponent: them, turn: this.state.duel && this.state.duel.turn, self: summonedSelf || self, boardNames: { mine: this.state.thisBoard, theirs: this.state.thatBoard } })
                    await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                    mine = r.mine; theirs = r.theirs
                    done.push(describeStep(step))
                    continue
                }
                // "This card" is on the field once it has Summoned itself (Egotistical Ape's Level).
                const options = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step, self: (step.pick && step.pick.self && summonedSelf) || self, source: card })
                if (!options.length) {
                    // Nothing to pay a cost with stops the effect; otherwise this step just does nothing.
                    if (step.onto !== undefined) throw stop("You have no monster of the right Rank in your Extra Deck for that Xyz Monster.")
                    if (step.cost || step.pick.self) throw stop(`There's nothing for "${describeStep(step)}".`)
                    if (step.do === "move") lastMoved = 0 // so an "and if you do" after it doesn't happen (Neo-Spacian Marine Dolphin)
                    done.push(`${describeStep(step)} (nothing to choose)`)
                    continue
                }
                // House Duston: as many for each side.
                if (step.pick.evenSplit) {
                    const most = evenSplitMost(options, mine, theirs)
                    if (!most) throw stop("There must be a monster and a free Monster Zone for each side of the field.")
                    step = { ...step, pick: { ...step.pick, n: most } }
                }
                if (step.pick.totalLevel && !totalLevelPossible(step.pick.totalLevel, options.map(o => o.card))) throw stop(`No choice of cards has the total Level for "${describeStep(step)}".`)
                let picks = options
                // Mirror of the Ice Barrier: "up to 2 random cards": you say how many.
                if (step.pick.random && step.pick.upTo && options.length > 1) {
                    const i = await this.askChoice(card.name, `${describeStep(step)}: how many, up to ${options.length}?`.replace(/ \d+ random/, " random"), options.map((_, k) => `${k + 1}`))
                    if (i === null) throw stop(null)
                    picks = options.slice(0, i + 1)
                    step = { ...step, pick: { ...step.pick, n: i + 1, upTo: false } }
                }
                // "that target" again (Forbidden Lance: "it loses 800 ATK, but is unaffected ..."): the
                // same target pick as the step before means the card already chosen.
                const again = step.sameTarget && lastPicks.length ? options.filter(o => (lastTargets.length ? lastTargets : lastPicks).some(l => sameCopy(l.card, o.card))) : step.pick.target && lastTargetPick === JSON.stringify(step.pick) && lastTargets.length ? options.filter(o => lastTargets.some(l => l.key === o.key)) : null
                if (step.pick.target) lastTargetPick = JSON.stringify(step.pick)
                if (again && again.length) picks = again.map(o => ({ ...o }))
                // "Your opponent discards 1 card": they choose on their screen (or the bot does); with
                // no answer in time, at random.
                else if (step.pick.theirChoice) {
                    const n = Math.min(step.pick.n || 1, options.length)
                    let chosen = options.length <= n ? options : null
                    if (!chosen) {
                        const onField = !step.pick.from.includes("hand")
                        const answer = onField
                            ? await this.askOpponentChoice({ kind: "field", n, name: card.name, options: fieldChoices(options, thisBoard, thatBoard), text: step.theirTribute ? "to Tribute" : step.do === "swapControl" ? "to switch control of" : step.destroy ? "to be destroyed" : "to send to the graveyard" })
                            : await this.askOpponentChoice({ kind: "discard", n, name: card.name })
                        const ids = (answer && (answer.uids || answer.ids)) || []
                        chosen = onField ? options.filter((o, i) => ((answer && answer.picks) || []).includes(i)).slice(0, n) : options.filter(o => hasIt(ids, o.card)).slice(0, n)
                        if (chosen.length < n) chosen = [...chosen, ...[...options.filter(o => !chosen.includes(o))].sort(() => Math.random() - 0.5).slice(0, n - chosen.length)]
                    }
                    picks = chosen.map(o => ({ ...o }))
                }
                // The monster it battled, and random cards, aren't chosen.
                else if (!step.pick.all && !step.pick.self && !step.pick.battled && !step.pick.battling && !step.pick.random) {
                    // Cards that don't go together are asked for again, saying why: ending the effect here would lose
                    // what it already moved (Photon Veil's 3 cards). Closing the picker still stops it.
                    const p = step.pick
                    const mismatch = (chosen) => {
                        const cards = chosen.map(c => c.card), different = (of) => new Set(cards.map(of)).size
                        // Rescue Rabbit: "2 ... with the same name".
                        // Oh Tokenbaum!: "2 or more Tokens with the same Level".
                        if (p.sameLevel && (cards.length < p.sameLevel || different(levelOf) > 1)) return `Choose ${p.sameLevel} or more with the same Level.`
                        if (p.sameName && different(c => c.name) > 1) return "The cards you choose must have the same name."
                        // Machina Fortress: "whose total Levels equal 8 or more"; Tiger King: "with the same ATK".
                        if (p.minTotalLevel && cards.reduce((n, c) => n + levelOf(c), 0) < p.minTotalLevel) return `Their Levels must add up to ${p.minTotalLevel} or more.`
                        // The Puppet Magic of Dark Ruler: "whose total Levels exactly equal the Level of the selected" monster.
                        const levels = totalLevelProblem(p.totalLevel, cards)
                        if (levels) return levels
                        // Skull Conductor: "whose combined ATK is exactly 2000".
                        if (p.atkTotal && cards.reduce((n, c) => n + (Number(c.atk) || 0), 0) !== p.atkTotal) return `Their combined ATK must be exactly ${p.atkTotal}.`
                        // Luminous Dragon Ritual: "whose total Levels equal exactly 4".
                        if (p.exactTotalLevel && cards.reduce((n, c) => n + levelOf(c), 0) !== p.exactTotalLevel) return `Their Levels must add up to exactly ${p.exactTotalLevel}.`
                        if (p.sameAtk && different(c => Number(c.atk) || 0) > 1) return "The monsters you choose must have the same ATK."
                        // Destiny HERO - Dogma: "including at least 1 "Destiny HERO" monster".
                        if (p.including && !cards.some(c => matchesFilter(c, p.including))) return `At least 1 of them must be ${p.includingWords}.`
                        // Obedience Schooled: "with different names".
                        if (p.differentNames && different(c => c.name) < cards.length) return "The cards you choose must have different names."
                        // Tannhauser Gate: "2 monsters you control of the same Type".
                        if (p.sameRace && different(c => c.race) > 1) return "The monsters you choose must have the same Type."
                        if (p.differentLevels && different(c => levelOf(c)) < cards.length) return "The monsters you choose must have different Levels."
                        if (p.differentRaces && different(c => c.race) < cards.length) return "The monsters you choose must have different Types."
                        return null
                    }
                    for (let wrong = null; ;) {
                        const keys = await this.pickCards({ title: card.name, question: `${wrong ? `${wrong} ` : ""}${describeStep(step)}`, options, n: Math.min(p.n, options.length), upTo: !!p.upTo })
                        if (!keys) {
                            // Part of the effect has happened already and can't be taken back, and this step isn't
                            // optional (Herald of Pure Light: "then shuffle 1 card from your hand into the Deck").
                            const mustFinish = !p.upTo && !step.cost && done.length > 0 && !effect.steps.slice(0, stepsDone).every(undoable)
                            if (mustFinish && !this.closed) {
                                await this.dialogsSettled()
                                if ((await this.askChoiceNow(card.name, `This effect isn't finished. You still have to: ${describeStep(step)}.`, ["Go Back and Choose", "Stop the Effect Here"], { cancel: false })) !== 1) continue
                            }
                            throw stop(null)
                        }
                        picks = options.filter(o => keys.includes(o.key)).map(o => ({ ...o }))
                        wrong = mismatch(picks)
                        if (!wrong) break
                    }
                }
                // Skill Prisoner: the card it targets is guarded this turn.
                const guarded = prisonerOf(card, step, picks, this.state.duel && this.state.duel.turn)
                if (guarded) throw Object.assign(new Error(""), { quiet: true, negated: { by: them, name: "Skill Prisoner" } })
                // Shift, Fairy's Hand Mirror: your opponent chose to move your one target: they pick the new one.
                if (retarget && step.pick.target && picks.length === 1 && ["monsters", "spelltraps"].includes(picks[0].zone)) {
                    const others = options.filter(o => o.key !== picks[0].key && canBecomeTarget(retarget, o))
                    if (others.length) {
                        const answer = others.length === 1 ? { picks: [0] } : await this.askOpponentChoice({ kind: "field", n: 1, name: retarget.name, options: fieldChoices(others, thisBoard, thatBoard), text: `as the new target of ${card.name}` })
                        const to = others[((answer && answer.picks) || [])[0] ?? Math.floor(Math.random() * others.length)] || others[0]
                        picks = [{ ...to }]
                        done.push(`${retarget.name}: the target is now ${to.card.set ? "a face-down card" : to.card.name}`)
                    }
                    retarget = null
                }
                // Maiden with Eyes of Blue, Vivid Knight: your opponent may answer what was targeted. What has
                // left where it was isn't a target any more.
                if (step.pick.target && picks.length && !(again && again.length) && !chained && !effect.noResponse) {
                    const answer = await this.askAimed(card, self, picks, step)
                    if (answer && answer.negated) throw Object.assign(new Error(""), { quiet: true, negated: answer })
                    if (answer && answer.by) {
                        mine = this.state[thisBoard]
                        theirs = this.state[thatBoard]
                        start.mine = mine
                        start.theirs = theirs
                        const still = candidates({ mine, theirs, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: { ...step, pick: { ...step.pick, filter: { ids: picks.map(p => copyKey(p.card)) } } }, self, source: card })
                        picks = picks.map(p => still.find(o => o.side === p.side && o.zone === p.zone && sameCopy(o.card, p.card))).filter(Boolean).map(o => ({ ...o }))
                        if (!picks.length) {
                            done.push(`${describeStep(step)} (its target is gone)`)
                            lastMoved = 0
                            lastPicks = []
                            continue
                        }
                    }
                }
                // Bait Doll: your own Set card once this effect is over; theirs on their screen, now.
                if (step.do === "bait") {
                    lastPicks = picks
                    for (const p of picks) {
                        if (p.side === "mine") { this.baitNext = { index: p.index, key: copyKey(p.card) }; continue }
                        await this.askOpponentChoice({ kind: "bait", n: 1, name: card.name, options: [{ index: p.index, uid: copyKey(p.card) }], text: "reveal it" })
                        mine = this.roomNow()[this.state.thisBoard]
                        theirs = this.roomNow()[this.state.thatBoard]
                    }
                    done.push(describeStep(step))
                    continue
                }
                // Spirit Elimination: monsters its player controls are banished instead of the ones in their graveyard.
                for (const [side, user] of [["mine", me], ["theirs", them]]) {
                    const swap = markOf(this.state.duel, user, "spiritElimination") && spiritSwap(step, picks, side === "mine" ? mine : theirs, side)
                    if (!swap) continue
                    let chosen = swap.instead.length === swap.n ? swap.instead : null
                    if (!chosen && side === "mine") {
                        const keys = await this.pickCards({ title: "Spirit Elimination", question: `Banish which monster${swap.n === 1 ? "" : "s"} you control instead?`, options: swap.instead, n: swap.n, upTo: false })
                        if (!keys) throw stop(null)
                        chosen = swap.instead.filter(o => keys.includes(o.key))
                    }
                    if (!chosen) {
                        const answer = await this.askOpponentChoice({ kind: "field", n: swap.n, name: "Spirit Elimination", options: fieldChoices(swap.instead, thisBoard, thatBoard), text: "to be banished instead" })
                        chosen = swap.instead.filter((o, i) => ((answer && answer.picks) || []).includes(i)).slice(0, swap.n)
                        chosen = [...chosen, ...swap.instead.filter(o => !chosen.includes(o))].slice(0, swap.n)
                    }
                    picks = swapped(picks, swap, chosen)
                    done.push(`Spirit Elimination: ${chosen.map(o => o.card.set ? "a face-down monster" : o.card.name).join(", ")} instead`)
                }
                // Cards from your Deck or Extra Deck come out through the server first.
                const searched = picks.some(p => p.zone === "deck")
                for (const p of picks.filter(p => p.zone === "deck" || p.zone === "extraDeck")) {
                    const r = await this.deckOp("take", { pile: p.zone === "deck" ? "mainDeck" : "extraDeck", id: p.card.id, uid: p.card.uid })
                    if (!r.card) throw stop(`${p.card.name} isn't in your Deck any more.`)
                    p.card = r.card
                    p.zone = "taken"
                    mine = { ...mine, hand: r.hand, graveyard: r.graveyard }
                }
                // Combination Attack: the Union Monster comes back in Attack or Defense Position.
                if (step.do === "unionUnequip" && step.eitherPosition && picks.length) step = { ...step, position: (await this.askPosition(picks[0].card.name)) || "attack" }
                if (chateauSaves(step, card, mine, picks) && (await this.askChoice("Madolche Chateau", `Add ${picks.filter(p => p.zone === "graveyard" && p.side === "mine").map(p => p.card.name).join(" and ")} to your hand instead of returning to the Deck?`, ["Add to Hand", "Return to the Deck"])) === 0) step = { ...step, to: "hand", top: undefined, bottom: undefined, say: undefined }
                if (step.to === "field" && step.do === "move" && !step.control && !step.onto) {
                    for (const p of picks) {
                        const from = { hand: "hand", graveyard: "graveyard", banished: "banished", taken: "deck" }[p.zone] || p.zone
                        // Tyrant Dragon, from the graveyard: "unless you Tribute 1 Dragon monster".
                        if (p.card.name === "Tyrant Dragon" && from === "graveyard") {
                            const tribute = { do: "move", to: "graveyard", cost: true, tribute: true, pick: { from: ["monsters"], side: "mine", filter: { kind: "monster", race: "Dragon" }, n: 1, all: false, upTo: false } }
                            const dragons = candidates({ mine, theirs, step: tribute, self, source: card })
                            if (dragons.length) {
                                const keys = await this.pickCards({ title: p.card.name, question: "Tribute which Dragon monster to Special Summon it from the graveyard?", options: dragons, n: 1, upTo: false })
                                if (!keys) throw stop(null)
                                const paid = applyStep({ mine, theirs, step: tribute, picks: dragons.filter(o => keys.includes(o.key)), me, opponent: them, turn: this.state.duel && this.state.duel.turn, self })
                                await this.writeBoards(paid.mine, paid.theirs, { mine, theirs })
                                mine = paid.mine; theirs = paid.theirs
                                done.push("Tribute 1 Dragon monster")
                                continue
                            }
                        }
                        if (!(await this.confirmSummon(p.card, "special", from, card && card.name))) throw stop(null)
                    }
                }
                const position = step.defenseOrSet ? ((await this.askChoice(picks.map(p => p.card.name).join(", "), "Special Summon it in:", ["Face-Up Defense Position", "Face-Down Defense Position"])) === 1 ? "set" : "defense") : step.attackOrSet ? ((await this.askChoice(picks.map(p => p.card.name).join(", "), "Special Summon it in:", ["Face-Up Attack Position", "Face-Down Defense Position"])) === 1 ? "set" : "attack") : step.to === "field" && !step.position && step.do === "move" ? await this.askPosition(picks.map(p => p.card.name).join(", ")) : null
                const r = applyStep({ mine, theirs, step, picks, me, opponent: them, position, turn: this.state.duel && this.state.duel.turn, self: summonedSelf || self, phase: this.state.duel && this.state.duel.phase, boardNames: { mine: this.state.thisBoard, theirs: this.state.thatBoard } })
                if (r.blocked) Alert.alert(card.name, r.blocked)
                if (step.tribute) tributed.push(...picks.map(p => p.card).filter(c => c.user === me || !c.user))
                // "It cannot attack this turn", "cannot attack directly": mark the monsters this step summoned.
                if ((step.noAttackThisTurn || step.noDirectAttack) && r.placed.length && this.state.duel) {
                    const m1 = [...r.mine.m1]
                    for (const { index, id } of r.placed) {
                        const slot = m1[index]
                        const here = slot && slot.card ? slot.card : slot
                        if (here && here.id === id) m1[index] = { ...here, [step.noDirectAttack ? "noDirectTurn" : "noAttackTurn"]: this.state.duel.turn }
                    }
                    r.mine = { ...r.mine, m1 }
                }
                if (step.cost && picks.length) paidPicks = picks
                if (self && step.pick.self && step.do === "move" && step.to === "field" && r.placed.length) summonedSelf = { ...self, zone: "monsters", side: "mine", index: r.placed[0].index, id: r.placed[0].id }
                if (step.pick.target && picks.length) lastTargets = picks
                lastPicks = step.addPicks ? [...lastPicks, ...picks] : picks
                if (!step.keepMoved) lastMoved = r.moved
                if (r.replaced) replaced.push(...r.replaced)
                // Fiendish Chain: tie this card to the monster it targets (it leaves with it).
                if (step.tie) r.mine = tieCard(r.mine, self, card, picks[0], picks[0] && picks[0].side === "mine" ? this.state.thisBoard : this.state.thatBoard)
                // Call of the Haunted and the like: tie this card to the monster it summoned.
                if (step.bond && self && self.zone === "spelltraps" && r.placed.length) {
                    const st = [...r.mine.st]
                    const slot = st[self.index]
                    const here = slot && slot.card ? slot.card : slot
                    if (here && here.exists && sameCopy(here, card)) {
                        st[self.index] = { ...here, equippedTo: { board: this.state.thisBoard, index: r.placed[0].index, id: r.placed[0].id, ...uidOf(r.placed[0]), bond: true } }
                        r.mine = { ...r.mine, st }
                    }
                }
                // A cost's cards miss the timing of their "When ... : You can" effects (see
                // server/shared/triggers.js): the mark goes with the cost.
                const costIds = step.cost ? picks.map(p => p.card && p.card.id).filter(id => id != null) : []
                // Trap Dustshoot: cards from their hand go back into their Deck (the server does it,
                // server/src/rules.js applyToTheirDeck), in the same write that takes them out.
                const fromTheirs = r.toDeck.some(x => x.side === "theirs") ? backToTheirDeck(picks, step, me) : []
                const extra = { ...(costIds.length ? { "duel.missedTiming": { ids: costIds, uids: picks.map(p => copyKey(p.card)).filter(id => id != null), at: Date.now(), ...(step.tribute ? { tributed: picks.map(p => copyKey(p.card)) } : {}), source: { name: card.name, id: card.id, ...uidOf(card), type: card.type, attribute: card.attribute, race: card.race } } } : {}), ...(fromTheirs.length ? { "duel.toTheirDeck": theirDeckField(this.state.thatBoard, fromTheirs, Date.now()) } : {}) }
                await this.writeBoards(r.mine, r.theirs, { mine, theirs }, extra)
                mine = r.mine
                theirs = r.theirs
                for (const { side, card: back, top, bottom } of r.toDeck) {
                    if (side === "mine") await this.deckOp("put", { pile: /Fusion|Synchro|XYZ/.test(back.type || "") ? "extraDeck" : "mainDeck", card: back, position: top ? "top" : bottom ? "bottom" : "shuffle" })
                }
                if (!fromTheirs.length && r.toDeck.some(x => x.side === "theirs")) Alert.alert(card.name, "Your opponent's cards go back into their own Deck: ask them to put them back.")
                // Field-Commander Rahz: the card goes on top, so the Deck isn't shuffled after it.
                if (searched && !(step.to === "deck" && (step.top || step.bottom))) await this.deckOp("shuffle")
                if (r.full) Alert.alert("No free Monster Zone", "The card went to the graveyard instead.")
                done.push(describeStep(step))
            }
            // Spirit Reaper: "After resolving a card effect that targets this face-up card, destroy this card."
            const reapers = (this.effectTargets || []).filter(o => /After resolving a card effect that targets this face-up card, destroy this card/i.test(o.card.desc || ""))
            for (const o of reapers) {
                const side = o.side === "mine" ? mine : theirs
                const slot = side.m1[o.index]
                const here = slot && slot.card ? slot.card : slot
                if (!here || !here.exists || here.set || !sameCopy(here, o.card)) continue
                const r = applyStep({ mine, theirs, step: { do: "move", pick: { from: ["monsters"], side: o.side, filter: {}, n: 1 }, to: "graveyard", destroy: true }, picks: [o], me, opponent: them })
                await this.writeBoards(r.mine, r.theirs, { mine, theirs })
                mine = r.mine
                theirs = r.theirs
                done.push(`${here.name} is destroyed (it was targeted)`)
            }
            // A Normal Spell or Trap goes to the graveyard once it resolves.
            // Kunai with Chain and the like stay on the field while equipped, through their later effects too.
            const stays = !!self && [mine.st[self.index]].some(z => { const c = z && z.card ? z.card : z; return c && c.exists && c.equippedTo })
            if (self && self.zone === "spelltraps" && leavesAfterUse(card) && !stays) {
                const st = [...mine.st]
                const here = st[self.index]
                if (here && here.exists && sameCopy(here, card)) {
                    st[self.index] = { card: { defenseMode: false, exists: false } }
                    const after = { ...mine, st, graveyard: [...mine.graveyard, { ...here, exists: false, set: false, defensePosition: false }] }
                    await this.writeBoards(after, theirs, { mine, theirs })
                    mine = after
                }
            }
        } catch (error) {
            // The field changed while you were choosing, and nothing was paid: choose again on it as it is.
            if (error.gone && !done.length && !wasSet) again = sourceNow(self, [this.state[thisBoard], this.state[thatBoard]])
            if (error.negated) {
                wasNegated = true
                Alert.alert(card.name, `${error.negated.by} negated it with ${error.negated.name || "a card"}.`)
                done.length = 0
                tributed.length = 0
                // Its costs stay paid, and it still counts as used ("once per turn").
                const { duel } = this.state
                const fields = {}
                const used = duel ? useEntry(duel, me, card, effect, self) : null
                if (used) fields["duel.used"] = [...(duel.used || []).filter(u => u && (u.duel || u.turn === duel.turn)), used]
                const once = markWhileUp(this.state[this.state.thisBoard], effect, self)
                if (once) fields[`${this.state.thisBoard}.${once.row}`] = once.list
                if (Object.keys(fields).length) await this.updateDuel(fields).catch(() => { })
            }
            if (!error.quiet && !again) Alert.alert(`Couldn't finish ${card.name}`, error.message)
            if (error.quiet && !error.negated && done.length && effect.steps.slice(0, stepsDone).every(undoable)) {
                await this.writeBoards(start.mine, start.theirs, { mine, theirs }).catch(() => { })
                done.length = 0
                tributed.length = 0
            }
        }
        if (again) {
            this.runningEffect = false
            this.effectUnsaved = false
            if ((await this.askChoice(card.name, "The field changed while you were choosing. Choose again?", ["Choose Again", "Stop"])) !== 0) return
            const still = sourceNow(again, [this.state[thisBoard], this.state[thatBoard]])
            if (!still) return Alert.alert(card.name, "It isn't where it was any more.")
            return this.runEffectSteps(card, written, still, { chained, link, paid })
        }
        const activated = done.length > 0 || wasNegated
        // Cancelled before it did anything: Set again, as it was.
        if (wasSet && !activated) {
            const b = this.state[thisBoard], slot = b.st[self.index], here = slot && slot.card ? slot.card : slot
            if (here && here.exists && !here.set && sameCopy(here, card)) await this.updateDuel({ [`${thisBoard}.st`]: b.st.map((z, i) => (i === self.index ? { ...here, set: true } : z)) }).catch(() => { })
            await this.waitForRoom(s => { const z = s[thisBoard].st[self.index], c = z && z.card ? z.card : z; return !!(c && c.set) }, 3000)
        }
        if (done.length) {
            const { duel } = this.state
            const locks = duel ? locksFromUsing(card, { by: me, turn: duel.turn }) : []
            const fields = { "duel.event": { by: me, kind: "effect", name: card.name, steps: done.map(d => sayWords(effect, d)), ...(replaced.length ? { replaced } : {}) } }
            // Soul Charge and the like: no Battle Phase (or no Special Summons) for the rest of the turn.
            // Sangan: "...you cannot activate cards, or the effects of cards, with that name": the names of
            // the cards the effect added to the hand (server/shared/turn-locks.js).
            if (effect.note && NAME_LOCK.test(effect.note)) {
                const names = [...new Set((mine.hand || []).filter(c => c && !handBefore.has(c.id)).map(c => c.name))]
                if (names.length) locks.push({ by: me, turn: duel.turn, kind: "name", names, source: card.name })
            }
            if (locks.length) fields["duel.locks"] = [...(duel.locks || []).filter(l => l && l.turn >= duel.turn), ...locks]
            // Once per turn: remember the use (the server keeps this turn's and "once per Duel" ones).
            const used = duel ? useEntry(duel, me, card, effect, self) : null
            if (used) fields["duel.used"] = [...(duel.used || []).filter(u => u && (u.duel || u.turn === duel.turn)), used]
            const once = markWhileUp(this.state[this.state.thisBoard], effect, self)
            if (once) fields[`${this.state.thisBoard}.${once.row}`] = once.list
            await this.updateDuel(fields).catch(() => { })
        }
        // Out of the Blue goes, and your graveyard with it: last, so no later write brings those cards back.
        if (this.luckyToss) { const luckyToss = this.luckyToss; this.luckyToss = null; await this.updateDuel({ "duel.luckyToss": luckyToss }).catch(() => { }) }
        if (this.aimedAtGrave && activated && ((this.state[thatBoard] || {}).st || []).some(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && c.name === "Out of the Blue" })) await this.updateDuel({ "duel.graveAim": { by: me, at: Date.now() } }).catch(() => { })
        this.aimedAtGrave = false
        this.runningEffect = false
        this.effectUnsaved = false
        if (done.length && tributed.length) await this.offerTributeTriggers(tributed)
    }
    // "Once per turn", "You can only use 1 Redox effect per turn": why it can't be used again, or null.
    limitProblem = (card, effect, self) => {
        const early = deckNeedsProblem(effect, this.state.mainDeck) || timingProblem(effect, this.state.duel, this.props.user.username, card) || boardNeedsProblem(effect, this.state[this.state.thisBoard], this.state[this.state.thatBoard], card) || handNeedsProblem(effect, this.state[this.state.thatBoard]) || materialNeedsProblem(effect, card) || ownNeedsProblem(effect, this.state[this.state.thisBoard], card, this.state.duel, this.state[this.state.thatBoard]) || banishCostProblem(effect, this.state[this.state.thisBoard], this.state[this.state.thatBoard])
        if (early) return early
        const turnLocked = this.turnLockProblems(card, effect, self)
        if (turnLocked.length) return turnLocked.join(" ")
        const locked = lockedOut(this.roomNow(), card)
        if (locked) return locked
        // Majesty's Fiend: "Neither player can activate monster effects."
        const fiend = monsterEffectsBlocked(card, [this.state.hostBoard, this.state.guestBoard])
        if (fiend && !sameCopy(fiend, card)) return `${fiend.name} stops both players activating monster effects.`
        if (usedWhileUp(effect, self)) return "This effect can only be used once while this card is face-up on the field. You've used it already."
        if (!this.state.duel || !usedAlready(this.state.duel, this.props.user.username, card, effect, self)) return null
        const limit = effect.limit
        const why = limit.shared === "effect" ? `You can only use 1 "${card.name}" effect per turn.`
            : limit.shared === "activate" ? `You can only activate 1 "${card.name}" per turn.`
                : limit.times === 2 ? "You can only use this effect twice per turn."
                : limit.per === "duel" ? "You can only use this effect once per Duel."
                    : limit.hard ? `You can only use this effect of "${card.name}" once per turn.` : "This effect can only be used once per turn."
        return `${why} You've used it already${limit.per === "duel" ? " this Duel" : " this turn"}.`
    }
    // The turn's restrictions on using this effect (server/shared/turn-locks.js, restrictions.js locks).
    turnLockProblems = (card, effect, self) => {
        const room = this.roomNow(), me = this.props.user.username
        const out = lockProblems(room, me, { kind: "activate", card, effect, zone: (self && self.zone) || null })
        for (const kind of effectActions(effect)) {
            out.push(...lockProblems(room, me, { kind, using: card }))
            if (kind === "special") out.push(...summonProblems({ name: "a monster", type: "Effect Monster" }, { how: "special", using: card, boards: [this.state[this.state.thisBoard], this.state[this.state.thisBoard === "hostBoard" ? "guestBoard" : "hostBoard"]], duel: this.state.duel, username: me }).filter(p => /^You activated/.test(p)))
        }
        return [...new Set(out)]
    }
    // Effects that happen when something is done to a card, offered one after the other once
    // nothing else is going on (an effect being carried out, a summon being chosen, a battle).
    // Inferno Reckless Summon (server/shared/inferno.js), in your hand or Set: offered after the
    // monster's own Summon effects, once exactly 1 monster with 1500 or less ATK was just Special
    // Summoned to your field in your Main Phase. Using one of those effects first ends the moment.
    infernoOffer = (before, room, board) => {
        const m = room.duel && room.duel.summonMoment
        const was = before.duel && before.duel.summonMoment
        if (!m || m.board !== board || m.claimed || (was && sameCopy(was, m) && was.index === m.index && was.turn === m.turn)) return null
        const duel = room.duel
        if (duel.turnPlayer !== this.props.user.username || !/^main/.test(duel.phase || "") || infernoProblem(room, board)) return null
        const b = room[board] || {}
        const setAt = (b.st || []).findIndex(slot => { const c = slot && slot.card ? slot.card : slot; return c && c.exists && c.set && isInferno(c) && c.setTurn !== duel.turn })
        const inHand = (b.hand || []).find(isInferno)
        const card = setAt >= 0 ? (b.st[setAt].card || b.st[setAt]) : inHand
        if (!card) return null
        return { inferno: true, card, setAt, what: `(${m.name} was Special Summoned)` }
    }
    queueTriggers = (found) => {
        this.triggerQueue = [...(this.triggerQueue || []), ...found]
        if (!this.offeringTriggers) this.offerQueuedTriggers()
    }
    offerQueuedTriggers = async () => {
        this.offeringTriggers = true
        // While you decide, duel.resolving says so (deciding: true): the bot holds its next move, and
        // a friend's screen waits (waitingOnOpponent), as for an effect being carried out.
        const markDeciding = () => {
            if (this.runningEffect || this.resolvingAt || !(this.triggerQueue || []).length) return
            const at = Date.now()
            this.resolvingAt = at
            this.decidingAt = at
            this.updateDuel({ "duel.resolving": { by: this.props.user.username, name: this.triggerQueue[0].card.name, deciding: true, at } }).catch(() => { })
        }
        const clearDeciding = () => {
            if (this.decidingAt && this.resolvingAt === this.decidingAt) {
                this.resolvingAt = null
                this.updateDuel({ "duel.resolving": null }).catch(() => { })
            }
            this.decidingAt = null
        }
        try {
            while ((this.triggerQueue || []).length) {
                markDeciding()
                await this.waitForRoom(s => !this.runningEffect && !s.tributeSummon && !s.ritualSummon && !s.battle && !s.actionPick, 60000)
                // A Summon waiting for an answer: its "when Summoned" effects wait too (and the
                // monster may be gone after it).
                const summonPending = d => !!(d && !d.result && (d.pendingSummon || (d.pendingActivation && d.pendingActivation.summon)))
                const answered = summonPending(this.state.duel)
                while (summonPending(this.state.duel)) await this.waitForRoom(s => !summonPending(s.duel), 60000)
                // They answered it with a card they're carrying out now (Super Polymerization): it finishes first.
                if (answered) await this.waitForRoom(s => !(s.duel && !s.duel.result && s.duel.resolving && s.duel.resolving.by !== this.props.user.username), 60000)
                // Not over another pop-up (your opponent's activation, a pile you're looking at):
                // asked once it's closed. During an attack it's asked over the attack dialog.
                await this.waitForRoom(s => !this.dialogShown(s, { exceptAttack: true }), 60000)
                let { card, effect, self, what } = this.triggerQueue[0]
                if (this.triggerQueue[0].inferno) {
                    const { setAt } = this.triggerQueue.shift()
                    await this.offerInferno(card, setAt)
                    continue
                }
                this.triggerQueue.shift()
                // A moment seen on the board (moments.js): only offered if it can be used now.
                // (This can run before the update that set it off is on screen: checked again a moment later.)
                if (effect.momentText && !this.momentUsable(card, effect, self)) {
                    await new Promise(r => setTimeout(r, 500))
                    if (!this.momentUsable(card, effect, self)) continue
                }
                // Inferno Reckless Summon waits behind this effect for the same Summon: say what carrying it out costs.
                const infernoNext = this.triggerQueue.some(t => t.inferno)
                // "Activate 1 of these effects" (Don Zaloog): one question, one of them carried out.
                const others = effect.choice ? this.triggerQueue.filter(t => sameCopy(t.card, card) && t.effect.choice === effect.choice) : []
                if (others.length) {
                    this.triggerQueue = this.triggerQueue.filter(t => !others.includes(t))
                    const options = [{ effect, self }, ...others]
                    const pick = await this.askChoice(`${card.name} ${what}`, "Activate 1 of these effects:", options.map(o => o.effect.steps.map(st => describeStep(st)).join(", then ")))
                    if (pick == null || pick < 0 || !options[pick]) continue
                    ;({ effect, self } = options[pick])
                } else {
                    const steps = effect.steps.map(st => sayStep(effect, st)).join(", then ")
                    const answer = await this.askChoice(`${card.name} ${what}`, `Its effect: ${steps}.${effect.note ? `\n\nYou do the rest by hand: ${effect.note}.` : ""}${infernoNext ? `\n\nIf you carry it out, you can't use ${INFERNO} for this Summon.` : ""}`, ["Carry It Out"])
                    if (answer !== 0) continue
                }
                // Where the card is now (it may have moved while the question was open; the room
                // update that showed it may not be on this screen yet).
                const where = (state) => {
                    const b = state[state.thisBoard]
                    if (!b) return null
                    if (self.zone === "monsters" || self.zone === "spelltraps") {
                        const slot = (self.zone === "monsters" ? b.m1 : b.st)[self.index]
                        const c = slot && slot.card ? slot.card : slot
                        return c && c.exists && sameCopy(c, card) ? self : null
                    }
                    if (self.zone === "deck") return self // Serpentine Princess: back in the Deck
                    const list = self.zone === "banished" ? b.banishedZone : b[self.zone]
                    const i = (list || []).map(c => c && c.id).lastIndexOf(card.id)
                    return i >= 0 ? { ...self, index: i } : null
                }
                // The monster it's about too (Slifer: the one just Summoned).
                const about = (state) => {
                    const b = self && self.battled
                    if (!b || b.zone !== "monsters") return true
                    const slot = ((state[b.side === "mine" ? state.thisBoard : state.thatBoard] || {}).m1 || [])[b.index]
                    const c = slot && slot.card ? slot.card : slot
                    return !!(c && c.exists && sameCopy(c, b))
                }
                if (self) await this.waitForRoom(s => !!where(s) && about(s), 3000)
                // An answer to an attack (Kiseitai): the attack has to be on this screen too.
                if (effect.steps.some(st => ["negateAttack", "redirectAttack", "tradeAttack"].includes(st.do))) await this.waitForRoom(s => !!(s.duel && s.duel.pendingAttack), 3000)
                const here = self ? where(this.state) : { none: true }
                if (!here) { Alert.alert(card.name, "It isn't where it was any more."); continue }
                // A Set Trap or Quick-Play Spell: turned face-up first.
                if (card.set && here.zone === "spelltraps") {
                    const st = [...this.state[this.state.thisBoard].st]
                    const slot = st[here.index] && st[here.index].card ? st[here.index].card : st[here.index]
                    if (!slot || !slot.set) continue
                    card = { ...slot, set: false }
                    st[here.index] = card
                    this.noteWrite([this.state.thisBoard])
                    await this.updateDuel({ [`${this.state.thisBoard}.st`]: st })
                    here.card = card
                    await this.waitForRoom(s => { const c = s[s.thisBoard].st[here.index]; const k = c && c.card ? c.card : c; return !!(k && k.exists && !k.set) }, 3000)
                }
                // The effect's own mark replaces the deciding one (runEffect), and clears it when done.
                await this.runEffect(card, effect, here.none ? null : here)
            }
        } finally {
            clearDeciding()
            this.offeringTriggers = false
        }
    }
    // Whether an effect whose moment just came can be used: not already used, its conditions met, and
    // something to pay and to target.
    momentUsable = (card, effect, self) => {
        if (this.limitProblem(card, effect, self) || materialNeedsProblem(effect, card) || needsProblem(effect, this.state[this.state.thisBoard])) return false
        const look = { mine: this.state[this.state.thisBoard], theirs: this.state[this.state.thatBoard], mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, self, source: card }
        const first = effect.steps.find(st => st.pick && !st.optional && (st.cost || st.pick.target || effect.steps.length === 1))
        if (!first || first.pick.self || first.pick.battled || first.pick.attacker) return true
        return candidates({ ...look, step: withCount(first, look.mine, [], 0, null, { theirs: look.theirs, self, turn: this.state.duel && this.state.duel.turn }) }).length > 0
    }
    // The question, then the activation: from the hand (placed face-up in a free Spell & Trap Zone)
    // or the Set card (flipped face-up), as if you'd activated it yourself.
    offerInferno = async (card, setAt) => {
        const room = this.roomNow()
        const board = this.state.thisBoard
        if (infernoProblem(room, board)) return // the moment passed (an effect was carried out)
        const monster = momentMonster(room, board)
        const answer = await this.askChoice(INFERNO, `${monster.card.name} was Special Summoned. Activate ${INFERNO}? You Special Summon every other ${monster.card.name} from your hand, Deck and graveyard; your opponent does the same for 1 of their face-up monsters.`, ["Activate"])
        if (answer !== 0 || infernoProblem(this.roomNow(), board)) return
        if (setAt >= 0) return this.useCardEffect(card, ["st", setAt])
        const st = (this.state[board] || {}).st || []
        const free = [1, 2, 3, 4, 5].find(i => vacant(st[i]))
        if (free == null) return Alert.alert(INFERNO, "You have no free Spell & Trap Zone.")
        await this.manageCardInHand("Activate", ["st", free], card)
    }
    // A FLIP effect of its own kind (server/shared/special-flips.js): the server carries it out on
    // both players' Decks (server/src/special-effects.js). Choices are asked here first.
    runSpecial = async (card, effect, self) => {
        this.runningEffect = true
        try {
            const answer = await this.askActivation(card, self)
            if (answer.negated) return
            const name = effect.steps[0].name
            const request = { name, id: card.id }
            if (name === "A Cat of Ill Omen") {
                const traps = []
                for (const c of this.state.mainDeck || []) if (/Trap/.test(c.type || "") && !traps.some(t => t.name === c.name)) traps.push(c)
                if (traps.length) {
                    const i = await this.askChoice(card.name, "Which Trap goes on top of your Deck?", traps.map(t => t.name))
                    if (i == null) return
                    request.choice = traps[i].id
                    const necrovalley = ["hostBoard", "guestBoard"].some(b => ((this.state[b] || {}).st || []).some(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && c.name === "Necrovalley" }))
                    if (necrovalley) request.toHand = (await this.askChoice(card.name, `"Necrovalley" is on the field: add ${traps[i].name} to your hand instead?`, ["Add to Hand", "Put on Top"])) === 0
                }
            }
            if (name === "Big Eye") {
                const { top = [] } = await duelDeck({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username, op: "special", name, id: card.id })
                const left = [...top], order = []
                while (left.length > 1) {
                    const i = await this.askChoice(card.name, `Which card goes ${["on top", "2nd from the top", "3rd from the top", "4th from the top"][order.length]}?`, left.map(c => c.name))
                    if (i == null) { order.push(...left.splice(0)); break }
                    order.push(...left.splice(i, 1))
                }
                order.push(...left)
                request.order = order.map(c => c.id)
            }
            const ask = (...a) => this.askChoice(...a)
            const deckCall = (extra) => duelDeck({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username, op: "special", name, id: card.id, ...extra })
            if (name === "Crystal Seer") {
                // The top 2, then the one to add (the other goes to the bottom of the Deck).
                const { top = [] } = await deckCall({})
                if (!top.length) return Alert.alert(card.name, "Your Deck is empty.")
                let i = top.length === 1 ? 0 : null
                while (i == null) i = await ask(card.name, `You excavated ${top.map(c => c.name).join(" and ")}. Add 1 to your hand (the other goes to the bottom of your Deck).`, top.map(c => c.name))
                request.choice = top[i].id
            }
            if (name === "Pot of Duality") {
                // The top 3, then the one to add.
                const { top = [] } = await deckCall({})
                if (!top.length) return Alert.alert(card.name, "Your Deck is empty.")
                let i = null
                while (i == null) i = await ask(card.name, `You excavated ${top.map(c => c.name).join(", ")}. Add 1 to your hand (the rest are shuffled back).`, top.map(c => c.name))
                request.choice = top[i].id
            }
            if (name === "Allure of Darkness" || name === "Common Charity") {
                const first = await this.deckOp("special", request)
                if (!first || !first.options) { if (first && first.text) Alert.alert(card.name, first.text); return }
                let i = null
                while (i == null) i = await ask(card.name, `You drew ${(first.drawn || []).map(c => c.name).join(" and ")}. Banish 1 ${name === "Common Charity" ? "Normal Monster" : "DARK monster"} from your hand.`, first.options.map(c => c.name))
                request.step = "banish"
                request.choice = first.options[i].id
            }
            if (name === "Monster Gate") {
                const mine = this.state[this.state.thisBoard]
                const own = (mine.m1 || []).map((slot, index) => ({ c: slot && slot.card ? slot.card : slot, index })).filter(x => x.c && x.c.exists)
                if (!own.length) return Alert.alert(card.name, "You need a monster to Tribute.")
                const i = await ask(card.name, "Tribute 1 monster:", own.map(x => (x.c.set ? `Face-down monster (zone ${x.index})` : x.c.name)))
                if (i == null) return
                request.choice = own[i].c.id
            }
            if (name === "Reasoning") {
                // Your opponent declares a Level (duel.pendingChoice, answered on their screen or by the bot).
                const { host, opponent, thisBoard } = this.state
                const me = this.props.user.username, them = me === host ? opponent : host
                const at = Date.now()
                await this.updateDuel({ "duel.pendingChoice": { kind: "declareLevel", by: me, board: thisBoard, chooser: them, at, turn: this.state.duel && this.state.duel.turn, name } })
                const answer = await this.choiceAnswered(at)
                if (!answer) return Alert.alert(card.name, `${them} didn't declare a Level.`)
                request.level = answer.level
            }
            if (name === "Elemental HERO Prisma") {
                // Reveal a Fusion Monster, then send one of its named materials from your Deck.
                const deckNames = new Set((this.state.mainDeck || []).filter(c => /Monster/.test(c.type || "")).map(c => c.name))
                const fusions = (this.state.extraDeck || []).filter(c => /Fusion/.test(c.type || "") && namedMaterials(c).some(n => deckNames.has(n)))
                if (!fusions.length) return Alert.alert(card.name, "No Fusion Monster in your Extra Deck lists a monster that's in your Deck.")
                const f = await ask(card.name, "Reveal 1 Fusion Monster from your Extra Deck:", fusions.map(c => c.name))
                if (f == null) return
                const listed = namedMaterials(fusions[f]).filter(n => deckNames.has(n))
                const m = listed.length === 1 ? 0 : await ask(card.name, `Send 1 of ${fusions[f].name}'s materials from your Deck to the graveyard:`, listed)
                if (m == null) return
                request.fusionId = fusions[f].id
                request.choice = listed[m]
            }
            // ---- each player, and your opponent's hand and field (the server carries them out) ----
            const mineNow = this.state[this.state.thisBoard] || {}, theirsNow = this.state[this.state.thatBoard] || {}
            const slotsOf = (b, row) => ((b && b[row]) || []).map((slot, index) => ({ c: slot && slot.card ? slot.card : slot, index })).filter(x => x.c && x.c.exists)
            const handOptions = (hand) => (hand || []).map((c, i) => ({ key: `hand:${i}:${c.id}`, card: c, side: "mine", zone: "hand", index: i }))
            const chooseFromHand = async (hand, n, question) => {
                const options = handOptions(hand)
                if (!options.length) return []
                let keys = null
                while (!keys) keys = await this.pickCards({ title: card.name, question, options, n: Math.min(n, options.length), upTo: false })
                return options.filter(o => keys.includes(o.key)).map(o => o.card.id)
            }
            if (name === "Dark World Dealings" || name === "Hand Destruction") {
                const n = name === "Hand Destruction" ? 2 : 1
                let hand = mineNow.hand || []
                if (name === "Dark World Dealings") {
                    const first = await this.deckOp("special", request)
                    if (!first || !first.hand) return
                    hand = first.hand
                    request.step = "discard"
                }
                // Your opponent chooses theirs on their screen (or the bot does) while you choose yours.
                const theirs = this.askOpponentChoice({ kind: "discard", n, name })
                request.mine = await chooseFromHand(hand, n, name === "Hand Destruction" ? "Send 2 cards from your hand to the graveyard" : "Discard 1 card")
                const answer = await theirs
                request.theirs = answer ? answer.ids : null
            }
            // Inferno Reckless Summon (server/shared/inferno.js): your opponent picks 1 of their
            // face-up monsters on their screen (with just one, it's that one).
            if (name === INFERNO) {
                const room = this.roomNow()
                const theirs = faceUpMonsters(room, this.state.thatBoard)
                if (theirs.length === 1) request.theirs = { index: theirs[0].index, id: theirs[0].card.id }
                else {
                    const answer = await this.askOpponentChoice({ kind: "infernoPick", name })
                    if (answer && answer.index != null) request.theirs = { index: answer.index, id: answer.id }
                }
            }
            if (name === "Magical Mallet") {
                const options = handOptions(mineNow.hand)
                const keys = options.length ? await this.pickCards({ title: card.name, question: "Shuffle which cards into your Deck? You draw the same number.", options, n: options.length, upTo: true }) : []
                if (!keys) return
                request.choice = options.filter(o => keys.includes(o.key)).map(o => o.card.id)
            }
            if (name === "Into the Void" && (mineNow.hand || []).length < 3) return Alert.alert(card.name, "You need 3 or more cards in your hand.")
            if (name === "Nobleman of Crossout") {
                const downs = [...slotsOf(mineNow, "m1").filter(x => x.c.set).map(x => ({ ...x, board: "mine", label: `Your face-down ${x.c.name} (zone ${x.index})` })),
                    ...slotsOf(theirsNow, "m1").filter(x => x.c.set).map(x => ({ ...x, board: "theirs", label: `Their face-down monster (zone ${x.index})` }))]
                if (!downs.length) return Alert.alert(card.name, "There's no face-down monster on the field.")
                const i = await ask(card.name, "Destroy and banish which face-down monster?", downs.map(x => x.label))
                if (i == null) return
                request.choice = { board: downs[i].board, index: downs[i].index }
            }
            if (name === "Nobleman of Extermination") {
                const downs = [...slotsOf(mineNow, "st").filter(x => x.c.set && !sameCopy(x.c, card)).map(x => ({ ...x, board: "mine", label: `Your Set ${x.c.name} (zone ${x.index})` })),
                    ...slotsOf(theirsNow, "st").filter(x => x.c.set).map(x => ({ ...x, board: "theirs", label: `Their Set card (zone ${x.index})` }))]
                if (!downs.length) return Alert.alert(card.name, "There's no face-down Spell or Trap Card on the field.")
                const i = await ask(card.name, "Destroy and banish which face-down card?", downs.map(x => x.label))
                if (i == null) return
                request.choice = { board: downs[i].board, index: downs[i].index }
            }
            if (name === "Trishula, Dragon of the Ice Barrier") {
                if ((theirsNow.hand || []).length) request.hand = (await ask(card.name, "Banish a random card from your opponent's hand?", ["Yes", "No"])) === 0
                const field = [...slotsOf(theirsNow, "m1").map(x => ({ ...x, row: "m1" })), ...slotsOf(theirsNow, "st").map(x => ({ ...x, row: "st" }))]
                if (field.length) {
                    const i = await ask(card.name, "Banish which card from your opponent's field?", [...field.map(x => (x.c.set ? `Face-down card (${x.row === "m1" ? "Monster" : "Spell & Trap"} Zone ${x.index})` : x.c.name)), "None"])
                    if (i != null && field[i]) request.field = { row: field[i].row, index: field[i].index }
                }
                const gy = theirsNow.graveyard || []
                if (gy.length) {
                    const i = await ask(card.name, "Banish which card from your opponent's graveyard?", [...gy.map(c => c.name), "None"])
                    if (i != null && gy[i]) request.gy = gy[i].id
                }
            }
            if (VIRUS_TRIBUTE[name]) {
                const own = virusTributes(name, mineNow)
                if (!own.length) return Alert.alert(card.name, "You don't control a DARK monster that fits its cost.")
                const i = await ask(card.name, "Tribute which DARK monster?", own.map(x => `${x.c.name} (${x.c.atk} ATK)`))
                if (i == null) return
                request.choice = own[i].c.id
                if (name === "Eradicator Epidemic Virus") {
                    const d = await ask(card.name, "Declare a type of card:", ["Spell", "Trap"])
                    if (d == null) return
                    request.declare = d === 0 ? "spell" : "trap"
                }
            }
            const result = await this.deckOp("special", request)
            if (result && (result.rolls || (result.text && SPECIAL_CARDS[name]))) Alert.alert(card.name, result.text)
        } catch (e) {
            Alert.alert(card.name, e.message || "That didn't work.")
        } finally {
            this.runningEffect = false
        }
    }
    // Droll & Lock Bird and Maxx "C" (server/shared/hand-traps.js): from the hand to the graveyard,
    // then (unless negated) the lock they put on the rest of the turn.
    runHandTrap = async (card, effect, self) => {
        await new Promise(done => this.setState({}, done)) // the latest room update first
        const { duel, thisBoard, host, opponent } = this.state
        const me = this.props.user.username, them = me === host ? opponent : host
        const problem = handTrapProblem(card, { duel, me, them })
        if (problem) return Alert.alert(card.name, problem)
        if (this.runningEffect) return
        this.runningEffect = true
        try {
            const b = this.state[thisBoard]
            const i = (b.hand || []).findIndex(c => c && sameCopy(c, card))
            if (i < 0) return
            const graveyard = [...(b.graveyard || []), { ...card, exists: false, set: false, defensePosition: false }]
            await this.updateDuel({ [`${thisBoard}.hand`]: b.hand.filter((c, k) => k !== i), [`${thisBoard}.graveyard`]: graveyard })
            const answer = await this.askActivation(card, { side: "mine", zone: "graveyard", index: graveyard.length - 1, id: card.id, card })
            const d = this.state.duel
            const fields = { "duel.event": { by: me, kind: "effect", name: card.name, steps: [describeStep(effect.steps[0])] } }
            if (!answer.negated) fields["duel.locks"] = [...(d.locks || []).filter(l => l && l.turn === d.turn), handTrapLock(card, { duel: d, me, them })]
            const used = useEntry(d, me, card, effect, self)
            if (used) fields["duel.used"] = [...(d.used || []).filter(u => u && (u.duel || u.turn === d.turn)), used]
            await this.updateDuel(fields).catch(() => { })
        } finally {
            this.runningEffect = false
        }
    }
    // Creature Swap (server/shared/creature-swap.js): you pick your monster, then your opponent
    // picks theirs on their screen; the server switches the two.
    runCreatureSwap = async (card, effect, self) => {
        const { thisBoard, duel, host, opponent } = this.state
        const me = this.props.user.username, them = me === host ? opponent : host
        const problem = swapProblem(this.roomNow(), thisBoard)
        if (problem) return Alert.alert(card.name, problem)
        if (this.runningEffect) return
        this.runningEffect = true
        try {
            const answer = await this.askActivation(card, self)
            if (!answer.negated) {
                const options = swappable(this.state[thisBoard], this.state[thisBoard === "hostBoard" ? "guestBoard" : "hostBoard"]).map(({ index, card: c }) => ({ key: `mine:monsters:${index}`, card: c, side: "mine", zone: "monsters", index }))
                let keys = null
                while (!keys) keys = await this.pickCards({ title: card.name, question: "Choose 1 monster you control to switch.", options, n: 1, upTo: false })
                const pick = options.find(o => o.key === keys[0])
                const d = this.state.duel
                await this.updateDuel({ "duel.pendingChoice": { kind: "creatureSwap", by: me, board: thisBoard, chooser: them, at: Date.now(), turn: d.turn, name: card.name, mine: { index: pick.index, id: pick.card.id } } })
            }
            // A Normal Spell goes to the graveyard once it resolves.
            const mine = this.state[thisBoard]
            const here = self && self.zone === "spelltraps" ? mine.st[self.index] : null
            if (here && here.exists && sameCopy(here, card)) {
                const st = [...mine.st]
                st[self.index] = { card: { defenseMode: false, exists: false } }
                await this.updateDuel({ [`${thisBoard}.st`]: st, [`${thisBoard}.graveyard`]: [...mine.graveyard, { ...here, exists: false, set: false, defensePosition: false }] })
            }
        } catch (e) {
            Alert.alert(card.name, e.message || "That didn't work.")
        } finally {
            this.runningEffect = false
        }
    }
    // Rivalry of Warlords or Gozen Match: you control more than one Type (Attribute) of monster,
    // so choose the one you keep; the others go to the graveyard (server/shared/field-rules.js).
    answerKeepGroup = async (room) => {
        const { thisBoard } = this.state
        const ask = room.duel.keepGroup[thisBoard]
        if (!ask || this.answeringKeep === ask.at) return
        this.answeringKeep = ask.at
        const word = ask.kind === "oneType" ? "Type" : "Attribute"
        let i = null
        while (i == null) i = await this.askChoice(ask.name, `You can only control 1 ${word} of monster. Which ${word} do you keep? Your other face-up monsters go to the graveyard.`, ask.options)
        await this.updateDuel({ [`duel.keepAnswer.${thisBoard}`]: ask.options[i] }).catch(() => { })
    }
    // Your opponent's Creature Swap: choose the monster you give them.
    // Your opponent's Dark World Dealings or Hand Destruction: you choose what you discard.
    askOpponentChoice = async ({ kind, n, name, options, text, optional, patient }) => {
        const { host, opponent, thisBoard } = this.state
        const me = this.props.user.username, them = me === host ? opponent : host
        const at = Date.now()
        await this.updateDuel({ "duel.pendingChoice": { kind, n, by: me, board: thisBoard, chooser: them, at, turn: this.state.duel && this.state.duel.turn, name, ...(options ? { options, text } : {}), ...(optional ? { optional: true } : {}) } })
        return this.choiceAnswered(at) // null: closed with no answer, and the effect does what its card says then
    }
    // Your opponent's answer to the question you asked at that time, however long they take. Null when
    // it was closed with no answer (the Duel Menu's "Duel Stuck?", the turn or the duel ending).
    choiceAnswered = async (at) => {
        const started = this.state.duel && this.state.duel.startedAt
        let answer = null, seen = false
        const sent = Date.now()
        for (;;) {
            await new Promise(r => setTimeout(r, 300))
            // This screen was left with the question still open: the effect stops here.
            if (this.closed) return new Promise(() => { })
            const d = this.state.duel
            if (!d || d.result || d.startedAt !== started) break
            if (d.choiceAnswer && d.choiceAnswer.at === at) answer = d.choiceAnswer
            else if (d.pendingChoice && d.pendingChoice.at === at) seen = true
            else if (seen || Date.now() - sent > 30000) break
            if (answer) break
        }
        // Closed here only while it's still this one: another question may be open by now.
        const now = this.state.duel && this.state.duel.pendingChoice
        if (now && now.at === at && !this.closed) await this.updateDuel({ "duel.pendingChoice": null }).catch(() => { })
        return answer
    }
    // Your answer to their question, sent until it lands; not sent to a question that has closed.
    sendChoice = async (p, answer) => {
        const open = () => { const now = this.lastRoom && this.lastRoom.duel && this.lastRoom.duel.pendingChoice; return !!now && now.at === p.at }
        for (let n = 0; n < 5 && !this.closed; n++) {
            if (!open()) return
            try { return await this.updateDuel({ "duel.choiceAnswer": { at: p.at, by: this.props.user.username, ...answer } }) } catch (e) { }
            await new Promise(r => setTimeout(r, 1000 * (n + 1)))
        }
        if (this.closed || !open()) return
        this.answeringChoice = null // asked again with the room's next update
        Alert.alert(p.name || "Your answer", "Your answer couldn't be sent. Check your connection: you'll be asked again.")
    }
    // Sea Lancer, Power Tool Dragon: "you can destroy 1 of those cards, instead" (server/shared/saving.js).
    answerSaving = async (room) => {
        const me = this.props.user.username
        for (const s of savingIn(room).filter(s => s.chooser === me && s.options.length)) {
            const asked = `${s.key} ${s.at}`
            if (this.askedSaving === asked) continue
            this.askedSaving = asked
            // Copies of a card are one answer.
            const options = s.options.filter((o, i) => s.options.findIndex(x => x.card.name === o.card.name) === i)
            const i = await this.askChoiceNow(`${s.card.name} would be destroyed`, `You can destroy 1 card equipped to it instead. Which one?`, [...options.map(o => o.card.name), `Let ${s.card.name} Be Destroyed`], { cancel: false })
            // Not answered in time: the first one, as the server would.
            const pick = options[i == null ? 0 : i]
            await this.updateDuel({ "duel.savingAnswer": { key: s.key, uid: pick ? copyKey(pick.card) : null } }).catch(error => { this.askedSaving = null; Alert.alert("Couldn't send your choice", error.message) })
        }
    }
    answerChoice = async (room) => {
        const p = room.duel && room.duel.pendingChoice
        if (!p || choiceFor(room.duel) !== this.props.user.username || this.answeringChoice === p.at) return
        this.answeringChoice = p.at
        this.choiceAsking = { at: p.at, name: p.name }
        try { await this.answerChoiceNow(room, p) } finally { if (this.choiceAsking && this.choiceAsking.at === p.at) this.choiceAsking = null }
    }
    // A question of theirs that closed while you were being asked (the turn ended, "Duel Stuck?"):
    // its window closes too, so you aren't left answering something nobody is waiting for.
    closeChoicePrompt = (room) => {
        const asking = this.choiceAsking, now = room.duel && room.duel.pendingChoice
        if (!asking || (now && now.at === asking.at)) return
        this.choiceAsking = null
        const { choicePick, actionPick, namePick } = this.state
        if (choicePick && choicePick.title === asking.name) this.endChoice(null)
        if (actionPick && actionPick.title === asking.name) this.finishPick(null)
        if (namePick && namePick.title === asking.name) this.endNamePick(null)
    }
    answerChoiceNow = async (room, p) => {
        const me = this.props.user.username
        const { thisBoard } = this.state
        // Still the question on the table: not after it was closed (the turn ended, "Duel Stuck?").
        const open = () => { const now = this.lastRoom && this.lastRoom.duel && this.lastRoom.duel.pendingChoice; return !this.closed && !!now && now.at === p.at }
        // Nothing to choose from: closed, so the effect that asked doesn't wait for an answer that can't come.
        const none = () => this.updateDuel({ "duel.pendingChoice": null }).catch(() => { this.answeringChoice = null })
        if (p.kind === "discard") {
            const hand = (room[thisBoard] && room[thisBoard].hand) || []
            const options = hand.map((c, i) => ({ key: `hand:${i}:${c.id}`, card: c, side: "mine", zone: "hand", index: i }))
            let keys = options.length ? null : []
            while (!keys && open()) keys = await this.pickCards({ title: p.name, question: `${p.by} activated ${p.name}. Choose ${Math.min(p.n || 1, options.length)} card${(p.n || 1) === 1 ? "" : "s"} to send from your hand to the graveyard.`, options, n: Math.min(p.n || 1, options.length), upTo: false })
            if (!keys) return
            const ids = options.filter(o => keys.includes(o.key)).map(o => o.card.id)
            await this.sendChoice(p, { ids, uids: options.filter(o => keys.includes(o.key)).map(o => copyKey(o.card)) })
            return
        }
        // Share the Pain, Shift: choose among cards on the field (p.options: their places).
        if (p.kind === "field") {
            const options = (p.options || []).map((o, i) => { const z = ((room[o.board] || {})[o.zone === "monsters" ? "m1" : "st"] || [])[o.index]; return { key: `field:${i}`, i, card: z && z.card ? z.card : z, side: o.board === thisBoard ? "mine" : "theirs", zone: o.zone, index: o.index } }).filter(o => o.card && o.card.exists)
            let keys = options.length ? null : []
            while (!keys && open()) keys = await this.pickCards({ title: p.name, question: `${p.by} activated ${p.name}. Choose ${p.n || 1} card${(p.n || 1) === 1 ? "" : "s"} ${p.text || ""}.`, options, n: Math.min(p.n || 1, options.length), upTo: false })
            if (!keys) return
            await this.sendChoice(p, { picks: options.filter(o => keys.includes(o.key)).map(o => o.i) })
            return
        }
        // Your opponent's Inferno Reckless Summon: choose 1 of your face-up monsters; every copy of
        // it in your hand, Deck and graveyard is Special Summoned.
        if (p.kind === "infernoPick") {
            const options = faceUpMonsters(room, thisBoard).map(({ index, card: c }) => ({ key: `mine:monsters:${index}`, card: c, side: "mine", zone: "monsters", index }))
            if (!options.length) return none()
            let keys = null
            while (!keys && open()) keys = await this.pickCards({ title: p.name, question: `${p.by} activated ${p.name}. Choose 1 of your face-up monsters: you Special Summon every other copy of it from your hand, Deck and graveyard.`, options, n: 1, upTo: false })
            if (!keys) return
            const pick = options.find(o => o.key === keys[0])
            await this.sendChoice(p, { index: pick.index, id: pick.card.id })
            return
        }
        // Magician's Circle: a step you carry out with your own cards (p.options[0]).
        // One of a few answers in words (Painful Choice, Ordeal of a Traveler).
        if (p.kind === "option") {
            let i = null
            while (i == null && open()) i = await this.askChoice(p.name, `${p.by} activated ${p.name}. ${p.text || "Choose one"}:`, p.options || [])
            if (i == null) return
            await this.sendChoice(p, { index: i })
            return
        }
        // Xyz Xtreme !!: one of your Xyz Monsters, or none; options holds the highest Rank.
        if (p.kind === "revealXyz") {
            const most = Number((p.options || [])[0]) || 0
            const options = (this.state.extraDeck || []).map((c, i) => ({ key: `extra:${i}`, card: c, side: "mine", zone: "extraDeck", index: i })).filter(o => o.card && matchesFilter(o.card, { kind: "monster", frame: "xyz", rankMax: most }))
            const keys = options.length && (await this.askChoice(p.name, `${p.by} activated ${p.name} and reveals an Xyz Monster. The lower ATK takes the difference as damage; if you reveal nothing, you take their monster's ATK.`, ["Reveal One", "Reveal Nothing"])) === 0
                ? await this.pickCards({ title: p.name, question: `Reveal which Xyz Monster (Rank ${most} or lower)?`, options, n: 1, upTo: false }) : null
            const shown = keys && options.find(o => keys.includes(o.key))
            await this.sendChoice(p, { card: shown ? { name: shown.card.name, atk: Number(shown.card.atk) || 0 } : null })
            return
        }
        // Question: a monster's name.
        if (p.kind === "name") {
            let name = null
            while (!name && open()) name = await this.askName({ title: p.name, question: `${p.by} activated ${p.name}. ${p.text}`, search: this.searchNames })
            if (!name) return
            await this.sendChoice(p, { name })
            return
        }
        if (p.kind === "ownStep") {
            const step = (p.options || [])[0]
            // Gilasaurus: "your opponent can Special Summon 1 monster from their GY".
            if (p.optional && candidates({ mine: room[thisBoard], theirs: room[this.state.thatBoard], mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: withCount(step, room[thisBoard], [], 0, null, { theirs: room[this.state.thatBoard] }) }).length
                && (await this.askChoice(p.name, `${p.by} used ${p.name}. You can: ${describeStep(step)}.`, ["Do It", "Skip"])) !== 0) {
                await this.sendChoice(p, { done: true })
                return
            }
            for (let i = 0; i < 60 && this.runningEffect; i++) await new Promise(r => setTimeout(r, 500))
            const look = { mine: room[thisBoard], theirs: room[this.state.thatBoard], mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck, step: step && withCount(step, room[thisBoard], [], 0, null, { theirs: room[this.state.thatBoard] }) }
            if (step && candidates(look).length) await this.runEffectSteps({ id: `choice-${p.at}`, name: p.name, type: "Spell Card" }, { text: p.text, steps: p.options, note: null, from: [], noResponse: true }, null)
            await this.sendChoice(p, { done: true })
            return
        }
        if (p.kind === "bait") {
            for (let i = 0; i < 60 && this.runningEffect; i++) await new Promise(r => setTimeout(r, 500))
            const at = (p.options || [])[0]
            if (at) await this.carryBait(at.index, at.uid).catch(() => { })
            await this.sendChoice(p, { done: true })
            return
        }
        // Reasoning: declare a monster Level.
        if (p.kind === "declareLevel") {
            const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
            let i = null
            while (i == null && open()) i = await this.askChoice(p.name, `${p.by} activated ${p.name}. Declare a monster Level:`, levels.map(n => `Level ${n}`))
            if (i == null) return
            await this.sendChoice(p, { level: levels[i] })
            return
        }
        const options = swappable(room[thisBoard], room[thisBoard === "hostBoard" ? "guestBoard" : "hostBoard"]).map(({ index, card: c }) => ({ key: `mine:monsters:${index}`, card: c, side: "mine", zone: "monsters", index }))
        if (!options.length) return
        let keys = null
        while (!keys && open()) keys = await this.pickCards({ title: p.name, question: `${p.by} activated ${p.name}. Choose 1 monster you control to switch with theirs.`, options, n: 1, upTo: false })
        if (!keys) return
        const pick = options.find(o => o.key === keys[0])
        await this.sendChoice(p, { index: pick.index, id: pick.card.id })
    }
    // What your opponent just did, for your hand traps: Droll & Lock Bird is offered once they add a
    // card from their Deck to their hand outside the Draw Phase, Maxx "C" once they Special Summon. Then Maxx "C"'s draws.
    watchForHandTraps = (before, room) => {
        const { thisBoard, host, opponent } = this.state
        if (!thisBoard || !room.duel || room.duel.result) return
        const me = this.props.user.username, them = me === host ? opponent : host
        const trap = handTrapOffer({ before, room, board: thisBoard, me, them, declined: this.passedOnMaxx })
        if (trap && !this.offeringHandTrap) {
            this.offeringHandTrap = true
            this.askChoice(trap.name, trap.name === "Droll & Lock Bird"
                ? `${them} added a card from their Deck to their hand. Send Droll & Lock Bird to the graveyard so neither player can add cards from their Deck to their hand for the rest of this turn?`
                : `${them} Special Summoned a monster. Send Maxx "C" to the graveyard to draw 1 card each time they Special Summon again this turn?`, ["Use It"])
                .then(i => {
                    const self = this.selfOf(trap, null)
                    if (i === 0 && self) return this.runHandTrap(trap, parseActions(trap).effects[0], self)
                })
                .finally(() => { this.offeringHandTrap = false })
        }
        const draws = maxxDraws({ duel: room.duel, me, them })
        if (draws && !this.maxxDrawing) {
            this.maxxDrawing = true
            ;(async () => {
                try {
                    await this.updateDuel({ "duel.locks": draws.locks })
                    for (let k = 0; k < draws.n; k++) await this.drawCard("effect")
                } catch (e) { } finally { this.maxxDrawing = false }
            })()
        }
    }
    // Your Deck changed without you (your opponent's Morphing Jar): fetch it again, so what you
    // can search for is right.
    refreshDeckIfChanged = (room) => {
        const b = room[this.state.thisBoard]
        if (!b || typeof b.deckCount !== "number" || !this.openingHandDealt || this.refreshingDeck) return
        if (b.deckCount === (this.state.mainDeck || []).length) return
        this.refreshingDeck = true
        setTimeout(async () => {
            try {
                const now = this.lastRoom && this.lastRoom[this.state.thisBoard]
                if (now && now.deckCount !== (this.state.mainDeck || []).length) {
                    const result = await duelDeck({ host: this.state.hostedBy || this.hostedBy, username: this.props.user.username, op: "get" })
                    this.setState({ mainDeck: result.mainDeck || [], extraDeck: result.extraDeck || [] })
                }
            } catch (e) { } finally { this.refreshingDeck = false }
        }, 1500)
    }
    // Waits (up to a few seconds) until the room the server sends back passes the test.
    waitForRoom = async (test, ms = 4000) => {
        for (let waited = 0; waited < ms; waited += 150) {
            if (test(this.state)) return true
            await new Promise(r => setTimeout(r, 150))
        }
        return test(this.state)
    }
    // "When this card is Tributed:" (the Hieratic Dragons): once the Tributed monsters are in your
    // graveyard, each one's effect is offered, one after the other.
    offerTributeTriggers = async (cards) => {
        const me = this.props.user.username
        for (const card of cards) {
            for (const effect of triggeredEffects(card, "tributed")) {
                const inGraveyard = (state) => ((state[state.thisBoard] || {}).graveyard || []).some(c => c && sameCopy(c, card))
                if (!(await this.waitForRoom(inGraveyard))) continue
                const steps = effect.steps.map(st => describeStep(st)).join(", then ")
                const answer = await this.askChoice(`${card.name} was Tributed`, `Its effect: ${steps}.`, ["Carry It Out"])
                if (answer !== 0) continue
                const self = this.selfOf(card, null)
                await this.runEffect(card, effect, self && self.zone === "graveyard" ? self : { side: "mine", zone: "graveyard", index: -1, id: card.id, card })
                if (card.user && card.user !== me) break
            }
        }
    }
    finishEquip = async (side, index) => {
        const { equipPick, thisBoard, thatBoard } = this.state
        this.setState({ equipPick: null })
        if (!equipPick) return
        const board = side === "mine" ? thisBoard : thatBoard
        const target = this.state[board].m1[index]
        const st = [...this.state[thisBoard].st]
        const card = st[equipPick.stIndex]
        if (!card || !card.exists || !sameCopy(card, equipPick.card) || !target || !target.exists) return
        st[equipPick.stIndex] = { ...card, equippedTo: { board, index, id: target.id, ...uidOf(target) }, ...(equipPick.statChoice ? { statChoice: equipPick.statChoice } : {}) }
        try {
            await this.updateDuel({
                [`${thisBoard}.st`]: st,
                "duel.event": { by: this.props.user.username, kind: "equipped", name: card.name, target: target.set ? "a face-down monster" : target.name },
            })
        } catch (error) {
            Alert.alert("Couldn't equip it", error.message)
        }
    }
    // At the start of each of your turns but the first player's first, draw a card for you.
    // duel.drawnTurn records it, so reloading the screen doesn't draw twice.
    // Future Fusion: "During your 1st Standby Phase after this card's activation: Show 1 Fusion Monster
    // in your Extra Deck and send the Fusion Materials listed on it from your Main Deck to the GY.
    // During your 2nd Standby Phase after this card's activation: Fusion Summon 1 Fusion Monster from
    // your Extra Deck with the same name as the monster you showed, and target it with this card.
    // When this card leaves the field, destroy that target. When that target is destroyed, destroy
    // this card." The face-up card keeps card.futureFusion = { turn, shown: { id, name } }; the
    // bond (equippedTo.bond, as for Call of the Haunted) destroys either with the other.
    maybeFutureFusion = async () => {
        const { duel, thisBoard } = this.state
        const me = this.props.user.username
        if (!duel || duel.result || duel.turnPlayer !== me || duel.phase !== "standby" || this.futureFusionTurn === duel.turn) return
        const board = this.state[thisBoard]
        const at = (board && board.st || []).findIndex(slot => { const c = slot && slot.card ? slot.card : slot; return c && c.exists && !c.set && !c.negated && FUTURE_FUSION.test(c.desc || "") && !(c.futureFusion && (c.futureFusion.done || c.futureFusion.turn === duel.turn)) })
        if (at < 0) return
        this.futureFusionTurn = duel.turn
        const slot = board.st[at]
        const card = slot && slot.card ? slot.card : slot
        const stage = card.futureFusion && card.futureFusion.shown ? 2 : 1
        const go = await new Promise(resolve => Alert.alert(card.name, stage === 1 ? "Your 1st Standby Phase since you activated it: show a Fusion Monster in your Extra Deck and send its Fusion Materials from your Deck to the graveyard?" : `Your 2nd Standby Phase: Fusion Summon ${card.futureFusion.shown.name} now?`, [
            { text: "Not now", style: "cancel", onPress: () => resolve(false) },
            { text: stage === 1 ? "Show One" : "Summon", onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) }))
        if (!go) return
        const them = this.state.thatBoard === "hostBoard" ? this.state.host : this.state.opponent
        try {
            if (stage === 1) {
                const fusions = (this.state.extraDeck || []).map((c, index) => ({ key: `mine:extraDeck:${c.id}:${index}`, card: c, side: "mine", zone: "extraDeck", index })).filter(o => /Fusion/.test(o.card.type || ""))
                if (!fusions.length) return Alert.alert(card.name, "You have no Fusion Monster in your Extra Deck.")
                const keys = await this.pickCards({ title: card.name, question: "Show which Fusion Monster?", options: fusions, n: 1, upTo: false })
                if (!keys || !keys.length) return
                const shown = fusions.find(o => keys.includes(o.key)).card
                const need = fusionMaterials(shown)
                const options = (this.state.mainDeck || []).map((c, index) => ({ key: `mine:deck:${c.id}:${index}`, card: c, side: "mine", zone: "deck", index })).filter(o => /Monster/.test(o.card.type || "") && mayBeMaterial(shown, o.card))
                const picked = await this.pickCards({ title: shown.name, question: `Send its Fusion Materials from your Deck: ${need.text}`, options, n: need.upTo ? options.length : Math.min(need.count, options.length), upTo: need.upTo })
                if (!picked) return
                const unfit = fusionProblem(shown, options.filter(o => picked.includes(o.key)).map(o => o.card))
                if (unfit) return Alert.alert(card.name, unfit)
                const graveyard = [...(board.graveyard || [])]
                for (const o of options.filter(o => picked.includes(o.key))) {
                    const taken = await this.deckOp("take", { pile: "mainDeck", id: o.card.id, uid: o.card.uid })
                    if (taken && taken.card) graveyard.push({ ...taken.card, exists: false, set: false, defensePosition: false })
                }
                await this.deckOp("shuffle")
                const st = [...board.st]
                st[at] = { ...card, futureFusion: { turn: duel.turn, shown: { id: shown.id, name: shown.name } } }
                await this.updateDuel({ [`${thisBoard}.st`]: st, [`${thisBoard}.graveyard`]: graveyard, "duel.event": { by: me, kind: "effect", name: card.name, steps: [`Showed ${shown.name} and sent ${picked.length} Fusion Material${picked.length === 1 ? "" : "s"} from the Deck to the graveyard`] } })
                return
            }
            const shown = card.futureFusion.shown
            const fusion = (this.state.extraDeck || []).find(c => sameCopy(c, shown)) || (this.state.extraDeck || []).find(c => c.name === shown.name)
            if (!fusion) return Alert.alert(card.name, `${shown.name} isn't in your Extra Deck any more.`)
            const m1 = [...board.m1]
            const zone = [1, 2, 3, 4, 5].find(i => vacant(m1[i]))
            if (!zone) return Alert.alert(card.name, "You have no free Monster Zone.")
            const taken = await this.deckOp("take", { pile: "extraDeck", id: fusion.id, uid: fusion.uid })
            if (!taken.card) return Alert.alert(card.name, `${shown.name} isn't in your Extra Deck any more.`)
            const position = await this.askPosition(shown.name)
            m1[zone] = { ...taken.card, exists: true, set: false, defensePosition: position === "defense", user: me, specialSummoned: true, summonedTurn: duel.turn }
            const st = [...this.state[thisBoard].st]
            st[at] = { ...card, futureFusion: { ...card.futureFusion, done: true }, equippedTo: { board: thisBoard, index: zone, id: taken.card.id, ...uidOf(taken.card), bond: true } }
            await this.updateDuel({ [`${thisBoard}.m1`]: m1, [`${thisBoard}.st`]: st, [`${thisBoard}.hand`]: taken.hand || this.state[thisBoard].hand, "duel.event": { by: me, kind: "effect", name: card.name, steps: [`Fusion Summon ${shown.name}, tied to ${card.name}`] } })
        } catch (error) {
            Alert.alert(`Couldn't finish ${card.name}`, error.message)
        }
        void them
    }
    // Carries out one of drawChoices(). False when there was nothing for it, so you draw as usual.
    insteadOfDraw = async (choice) => {
        const { thisBoard, duel } = this.state
        const { card, kind } = choice
        const board = () => this.state[thisBoard]
        const clean = c => ({ ...c, exists: false, set: false, defensePosition: false, highlighted: false })
        const finish = (fields, what) => this.updateDuel({ ...fields, "duel.drawnTurn": duel.turn, "duel.event": { by: this.props.user.username, kind: "effect", name: card.name, steps: [`${what} instead of the normal draw`] } })
        const toHand = (c, what, mark = {}) => finish({ [`${thisBoard}.hand`]: [...(board().hand || []), { ...clean(c), ...mark }] }, what)
        if (kind === "back" || kind === "fetch") {
            const gy = board().graveyard || [], got = gy[choice.index]
            await finish({ [`${thisBoard}.graveyard`]: gy.filter((_, i) => i !== choice.index), [`${thisBoard}.hand`]: [...(board().hand || []), clean(got)] }, `Add ${got.name} from the graveyard to the hand`)
            return true
        }
        if (kind === "revive") {
            const zone = [1, 2, 3, 4, 5].find(i => vacant((board().m1 || [])[i]))
            if (zone == null) { Alert.alert(card.name, "You have no free Monster Zone."); return false }
            const position = await this.askPosition(card.name)
            const m1 = [...board().m1]
            m1[zone] = { ...clean(card), exists: true, defensePosition: position === "defense", specialSummoned: true, summonedFrom: "graveyard", summonedTurn: duel.turn, banishWhenLeaves: true }
            await finish({ [`${thisBoard}.m1`]: m1, [`${thisBoard}.graveyard`]: (board().graveyard || []).filter((_, i) => i !== choice.index) }, `Special Summon ${card.name}`)
            return true
        }
        // Mystical Cards of Light: one more, then the usual draw.
        if (kind === "two") { if (this.state.mainDeck.length) await this.drawCard(); return false }
        const take = async c => { const r = await this.deckOp("take", { pile: "mainDeck", id: c.id, uid: c.uid }); if (!r || !r.card) throw new Error(`${c.name} isn't in your Deck.`); return r.card }
        if (kind === "excavate") {
            const top = (((await this.deckOp("excavate", { count: 1, name: card.name })) || {}).top || [])[0]
            if (!top) return false
            const got = await take(top)
            if (/Monster/.test(got.type || "") && got.race === choice.race) await finish({ [`${thisBoard}.graveyard`]: [...(board().graveyard || []), clean(got)] }, `Send ${got.name} to the graveyard`)
            else await toHand(got, `Add ${got.name} to the hand`)
            return true
        }
        // search, random: cards of your Deck by name.
        const pool = (((await this.deckOp("get")) || {}).mainDeck || []).filter(c => choice.filter ? matchesFilter(c, choice.filter) : String(c.name || "").includes(choice.named))
        const what = choice.what || `"${choice.named}" card`
        const n = choice.n || 1
        if (pool.length < n) { Alert.alert(card.name, `You need ${n === 1 ? "a" : n} ${what}${n === 1 ? "" : "s"} in your Deck, so you draw as usual.`); return false }
        const chosen = []
        while (chosen.length < n) {
            const left = pool.filter(c => !chosen.includes(c))
            const i = await this.askChoice(card.name, n === 1 ? `Add which ${what}?` : `Choose ${n} ${what}s (${chosen.length + 1} of ${n}):`, left.map(c => c.name))
            if (i == null) return false
            chosen.push(left[i])
        }
        const got = await take(chosen[Math.floor(Math.random() * chosen.length)])
        await toHand(got, `Add 1 ${what} from the Deck to the hand`, { addedFrom: { zone: "deck", turn: duel.turn, shown: true } })
        await this.deckOp("shuffle")
        return true
    }
    maybeAutoDraw = async () => {
        const { duel } = this.state
        const me = this.props.user.username
        if (!duel || duel.result || duel.turnPlayer !== me || duel.phase !== "draw") return
        if (duel.turn === 1 || duel.drawnTurn === duel.turn || !this.openingHandDealt) return
        if (this.autoDrawingTurn === duel.turn) return
        this.autoDrawingTurn = duel.turn
        // Reckless Greed: this Draw Phase is skipped.
        if (skipsDraw(duel, me)) {
            await this.act({ type: "draw" }, () => this.updateDuel({ "duel.drawnTurn": duel.turn })).catch(() => { this.autoDrawingTurn = null })
            Alert.alert("Draw Phase skipped", "A card's effect makes you skip this Draw Phase.")
            return
        }
        // Maharaghi: "during your next Draw Phase (before you draw)".
        const early = this.state[this.state.thisBoard]
        for (const [zone, cards] of [["hand", early.hand || []], ["monsters", (early.m1 || []).map(z => (z && z.card ? z.card : z))]]) {
            for (const [index, card] of cards.entries()) {
                if (!card || (zone === "monsters" && (!card.exists || card.set))) continue
                for (const effect of parseActions(card).effects.filter(e => e.trigger === "beforeDraw")) {
                    if (!ownNeedsProblem(effect, early, card, duel, this.state[this.state.thatBoard])) await this.runEffect(card, effect, { side: "mine", zone, index, id: card.id, uid: card.uid, card })
                }
            }
        }
        // Magical Blast, Skull Flame, Malefic World ...: something else instead of the normal draw (shared/normal-draw.js).
        const choices = drawChoices(this.state[this.state.thisBoard])
        if (choices.length) {
            const i = await this.askChoice("Your normal draw", "Draw as usual, or do this instead?", ["Draw as usual", ...choices.map(c => c.label)])
            if (i > 0) {
                try { if (await this.insteadOfDraw(choices[i - 1])) return } catch (error) { Alert.alert(`Couldn't finish ${choices[i - 1].card.name}`, error.message) }
            }
        }
        // The server says whether there was a card to draw. This phone's copy of the Deck may not have
        // loaded yet, and a request that failed says nothing about the Deck: neither loses the duel.
        let drew, before = false
        try {
            drew = await this.act({ type: "draw" }, () => { before = true; return this.deckOp("draw") })
        } catch (error) {
            return Alert.alert("Couldn't draw your card", `${error.message} Tap your Deck to draw it.`)
        }
        // The engine has noted the draw, or the loss, itself.
        if (!before) return
        try {
            if (!drew.drawn) {
                await this.updateDuel({ "duel.deckOut": me, "duel.drawnTurn": duel.turn })
            } else {
                await this.updateDuel({ "duel.drawnTurn": duel.turn })
            }
        } catch (error) {
            this.autoDrawingTurn = null
            console.log("auto draw failed", error)
        }
    }
    nextPhase = async () => {
        if (this.reviewing()) return
        if (this.waitingOnSummon() || this.waitingOnOpponent()) return
        const { duel, advancingPhase, host, opponent } = this.state
        const me = this.props.user.username
        if (!duel || duel.result || duel.turnPlayer !== me || advancingPhase) return
        if (Array.isArray(duel.upkeep) && duel.upkeep.length) return this.answerUpkeep()
        this.setState({ advancingPhase: true })
        try {
            let next = nextPhaseOf(duel)
            const row = (this.state[this.state.thisBoard] || {}).m1 || []
            const eager = duel.phase === "battle" && next !== "battle" ? row.find((c, i) => c && c.exists && mustAttack(c, { mine: this.state[this.state.thisBoard], theirs: this.state[this.state.thatBoard], turn: duel.turn }) && canAttack(c) && !(duel.attacks || []).includes(i)
                && !attackProblems({ attacker: this.statCard(this.state.thisBoard, i), attackerIndex: i, target: null, mine: this.state[this.state.thisBoard], theirs: this.state[this.state.thatBoard], turn: duel.turn, duel }).length) : null
            if (eager && (await this.askChoice(`${eager.name} must attack`, `${eager.name} hasn't attacked this turn, and it must attack if it can.`, ["Leave the Battle Phase Anyway"])) !== 0) return this.setState({ advancingPhase: false })
            const problem = next && phaseProblem(next, duel, me, [this.state[this.state.thisBoard], this.state[this.state.thisBoard === "hostBoard" ? "guestBoard" : "hostBoard"]])
            if (problem) {
                // Light checking: skip the Battle Phase, or go into it anyway.
                const choice = await this.askChoice("No Battle Phase", problem, [duel.phase === "main2" ? "Skip to the End Phase" : "Skip to Main Phase 2", "Enter It Anyway"])
                if (choice == null) return this.setState({ advancingPhase: false })
                if (choice === 0) next = duel.phase === "main2" ? "end" : "main2"
            }
            if (next) {
                // problem: the player was asked, and either skips the Battle Phase or enters it anyway.
                await this.act({ type: "phase", to: next, ...(problem ? { anyway: true } : {}) }, () => this.updateDuel({ "duel.phase": next }))
            } else {
                // The hand size limit: at the end of your turn, discard down to 6 cards.
                const fields = await this.handLimitDiscard()
                if (!fields) return this.setState({ advancingPhase: false })
                // The discard is saved first, so the log has it before the next turn starts.
                if (Object.keys(fields).length) await this.updateDuel(fields)
                if (Object.keys(fields).length && this.controlsGrimoire()) {
                    await new Promise(r => setTimeout(r, 1500))
                    for (let i = 0; i < 240 && (this.runningEffect || (this.triggerQueue || []).length); i++) await new Promise(r => setTimeout(r, 500))
                }
                await this.act({ type: "endTurn" }, () => {
                    const them = me === host ? opponent : host
                    // Gamble: "skip your next turn".
                    const skipped = (duel.locks || []).some(l => l && l.kind === "skipTurn" && l.by === them && l.turn === duel.turn + 1)
                    return this.updateDuel({ "duel.turn": duel.turn + (skipped ? 2 : 1), "duel.turnPlayer": skipped ? me : them, "duel.phase": "draw" })
                })
            }
        } catch (error) {
            Alert.alert("Couldn't change phase", error.message)
        }
        this.setState({ advancingPhase: false })
    }
    // ---- life points ----
    // Both players' ranks. The practice bot isn't in the list and has none.
    loadRanks = async () => {
        const me = this.props.user.username
        try {
            const [mine, players] = await Promise.all([myRank(me), listPlayers()])
            this.setState({ ranks: { ...Object.fromEntries(players.map(p => [p.username, p.rank])), [me]: mine } })
        } catch { /* offline: pictures without rings */ }
    }
    openLifePoints = (target) => this.reviewing() ? null : this.setState({ lifePointsCalculator: target })
    applyLifePoints = (target, lifePoints) => {
        const board = target === "me" ? this.state.thisBoard : this.state.thatBoard
        this.setState({ lifePointsCalculator: null })
        updateLifePoints({ hostUsername: this.state.hostedBy, location: [board, "lifePoints"], lifePoints })
    }
    flashDamage = () => {
        this.damageFlash.setValue(0.45)
        Animated.timing(this.damageFlash, { toValue: 0, duration: 700, useNativeDriver: false }).start()
    }
    // ---- Standby Phase payments (server/shared/upkeep.js) ----
    // "Pay 100 LP or destroy this card": asked once per card when your Standby Phase starts; the
    // End Phase ones (Koa'ki Meiru, Yubel) when your End Phase starts.
    answerUpkeep = async () => {
        if (this.answeringUpkeep) return
        this.answeringUpkeep = true
        try {
            for (;;) {
                const duel = this.state.duel
                const me = this.props.user.username
                const list = duel && !duel.result && duel.turnPlayer === me && Array.isArray(duel.upkeep) ? duel.upkeep : []
                const entry = list[0]
                if (!entry) break
                const board = this.state[entry.board]
                let answer
                if (entry.costs) {
                    // Koa'ki Meiru, Yubel: keep it with a card, or let it be destroyed.
                    const WORDS = { send: "Send a card from your hand", reveal: "Reveal a card in your hand", tribute: "Tribute a monster", sendHand: "Send your whole hand" }
                    const usable = entry.costs.filter(c => upkeepOptions(board, entry, c).length)
                    const choice = await this.askChoice(entry.name, usable.length ? `Keep ${entry.name}? Otherwise it's destroyed.` : `You have nothing to keep ${entry.name} with, so it's destroyed.`, usable.length ? [...usable.map(c => WORDS[c.kind]), "Destroy It"] : ["OK"])
                    if (choice == null && usable.length) break
                    const cost = usable[choice]
                    answer = false
                    if (cost && cost.kind === "sendHand") answer = { kind: "sendHand", index: -1 }
                    else if (cost) {
                        const options = upkeepOptions(board, entry, cost)
                        const keys = await this.pickCards({ title: entry.name, question: cost.kind === "tribute" ? "Tribute which monster?" : cost.kind === "send" ? "Send which card to the Graveyard?" : "Reveal which card?", options, n: 1, upTo: false })
                        if (!keys) continue
                        const picked = options.find(o => keys.includes(o.key))
                        answer = picked ? { kind: cost.kind, index: picked.index } : false
                    }
                } else {
                    const lp = Number(board.lifePoints) || 0
                    const canPay = lp > entry.pay
                    const choice = await this.askChoice(entry.name, canPay ? `Pay ${entry.pay} LP to keep ${entry.name}? Otherwise it's destroyed.` : `You can't pay ${entry.pay} LP, so ${entry.name} is destroyed.`, canPay ? [`Pay ${entry.pay} LP`, "Destroy It"] : ["OK"])
                    if (choice == null && canPay) break
                    answer = canPay && choice === 0
                }
                const r = resolveUpkeep(board, entry, answer, me)
                const fields = { [`${entry.board}.${entry.row}`]: r.board[entry.row], [`${entry.board}.m1`]: r.board.m1, [`${entry.board}.hand`]: r.board.hand, [`${entry.board}.graveyard`]: r.board.graveyard, [`${entry.board}.lifePoints`]: r.board.lifePoints, "duel.upkeep": list.slice(1).length ? list.slice(1) : null }
                if (r.event) fields["duel.event"] = r.event
                await this.updateDuel(fields)
                await this.waitForRoom(s => !(s.duel && Array.isArray(s.duel.upkeep) && s.duel.upkeep[0] && sameCopy(s.duel.upkeep[0], entry)), 4000)
            }
        } finally { this.answeringUpkeep = false }
    }
    // ---- answering an activation (server/shared/activation-responses.js) ----
    // Before your card's effect: the server answers at once when the other player has nothing
    // that could negate it; otherwise this waits for their answer. Returns duel.activationAnswer.
    // ---- the Chain, as each room update shows it (server/shared/activation-responses.js) ----
    // A card your opponent activated that resolved at once (you couldn't respond): shown here.
    // A link of yours the Chain stopped at (a Quick-Play Spell or a Trap you chained): carried
    // out here, then the Chain goes on.
    watchChain = (room) => {
        const me = this.props.user.username
        const duel = room.duel || {}
        const reveal = duel.reveal
        if (reveal && reveal.at && reveal.by !== me && reveal.at !== this.revealSeen) {
            const first = this.revealSeen === undefined
            this.revealSeen = reveal.at
            // Not one from before this screen opened.
            if (!first || Date.now() - reveal.at < 60000) this.setState({ reveal })
        } else if (this.revealSeen === undefined) this.revealSeen = (reveal && reveal.at) || null
        // Now you're asked about its targets (askAimed): that question takes the notice's place.
        const asked = duel.pendingActivation
        if (asked && asked.aimed && asked.by !== me && asked.at !== this.aimedSeen) {
            this.aimedSeen = asked.at
            this.setState(st => (st.reveal && sameCopy(st.reveal, asked) ? { reveal: null } : null))
        }
        // Cards your opponent added from their Deck with an effect that said which ones it could be.
        // Several in a row share one window.
        const added = (Array.isArray(duel.shown) ? duel.shown : []).filter(c => c && c.by !== me)
        const news = added.filter(c => c.at > (this.shownSeen === undefined ? Date.now() - 60000 : this.shownSeen))
        this.shownSeen = Math.max(this.shownSeen || 0, ...added.map(c => c.at))
        if (news.length) this.setState(st => ({ searched: { by: news[0].by, cards: [...((st.searched && st.searched.cards) || []), ...news] } }))
        const p = duel.pendingActivation
        if (!p || !p.resolving || duel.result) return
        const link = [...(p.chain || []), p].find(l => l.at === p.resolving)
        if (!link || link.by !== me || this.resolvingLink === link.at) return
        this.resolvingLink = link.at
        setTimeout(() => this.resolveChainLink(link), 300)
    }
    // Cards of yours your opponent is shown (SearchedCards on their screen). why: "revealed for Iron Core Luster".
    shownWrite = (cards, why) => {
        const duel = this.roomNow().duel || {}, at = Date.now(), before = Array.isArray(duel.shown) ? duel.shown : []
        return cards.length ? { "duel.shown": [...before.slice(-8), ...cards.map(c => ({ by: this.props.user.username, id: c.id, name: c.name, at, why }))] } : {}
    }
    resolveChainLink = async (link) => {
        // The Chain waits on this write: it's sent again until it lands (1, 2, 4, then every 10 seconds).
        const finish = async () => {
            // (Once even if the screen was left meanwhile: the effect did end.)
            for (let n = 0; n === 0 || !this.closed; n++) {
                const p = this.state.duel && this.state.duel.pendingActivation
                if (!p || p.resolving !== link.at) return
                try { return await this.updateDuel({ "duel.pendingActivation.resolving": null, "duel.pendingActivation.resolved": [...(p.resolved || []), link.at] }) } catch (e) { }
                await new Promise(r => setTimeout(r, n < 3 ? 1000 * 2 ** n : 10000))
            }
        }
        try {
            await this.waitForRoom(s => !this.runningEffect, 20000)
            const b = this.state[this.state.thisBoard]
            // From the field, or from the hand (Vivid Knight), where its place may have changed.
            const row = link.zone === "monsters" ? "m1" : link.zone === "hand" ? "hand" : "st"
            const at = row === "hand" ? ((b && b.hand) || []).findIndex(c => c && sameCopy(c, link)) : link.index
            const slot = b && b[row][at]
            const card = slot && slot.card ? slot.card : slot
            if (!card || (row !== "hand" && !card.exists) || !sameCopy(card, link)) {
                Alert.alert(link.name, row === "hand" ? "It isn't in your hand any more, so it does nothing." : "It isn't on the field any more, so it does nothing.")
                return
            }
            if (link.quick != null) {
                if (row === "m1" && (card.set || card.negated)) return Alert.alert(link.name, "Its effects are negated, or it's face-down, so it does nothing.")
                const p = (this.state.duel && this.state.duel.pendingActivation) || {}, links = [...(p.chain || []), p]
                const under = links[links.findIndex(l => l.at === link.at) - 1] || {}
                const answer = aimedEffect(parseActions(card).effects[link.quick], under.aimed)
                if (answer) await this.runEffect(card, answer, { side: "mine", zone: link.zone, index: at, id: card.id, ...uidOf(card), card }, { chained: true, link: 2, linkAt: link.at })
                return
            }
            const effects = chainEffects(card)
            // Chosen (and its cost paid) when it was chained; links from older apps ask now.
            let effect = effects[link.choice != null ? link.choice : 0]
            if (effects.length > 1 && link.choice == null) {
                const i = await this.askChoice(card.name, "Which effect?", effects.map(e => e.steps.map(st => describeStep(st)).join(", then ")))
                effect = effects[i == null ? 0 : i]
            }
            if (!effect) return
            const costs = link.choice != null && chainCosts(effect).length > 0
            await this.runEffect(card, costs ? withoutCosts(effect) : effect, { side: "mine", zone: "spelltraps", index: link.index, id: card.id, card }, { chained: true, link: (link.chain || []).length + 1, linkAt: link.at, ...(costs ? { paid: link.paid || [] } : {}) })
            const tributed = this.chainTributes && this.chainTributes.at === link.at ? this.chainTributes.cards : []
            this.chainTributes = null
            if (tributed.length) await this.offerTributeTriggers(tributed)
        } catch (e) {
            Alert.alert(link.name, (e && e.message) || "Couldn't carry it out.")
        } finally {
            await finish()
        }
    }
    // Response windows (the duel menu): whether you're asked about every card your opponent
    // activates and every monster they Summon. Kept on this phone; the room has it for the server.
    syncAlwaysAsk = (room) => {
        const me = this.props.user.username
        if (this.alwaysAskLoaded === undefined) {
            this.alwaysAskLoaded = false
            AsyncStorage.getItem("always-ask").then(v => {
                this.alwaysAskLoaded = true
                this.setState({ alwaysAsk: v === "true" }, () => this.lastRoom && this.syncAlwaysAsk(this.lastRoom))
            }).catch(() => { this.alwaysAskLoaded = true })
            return
        }
        if (!this.alwaysAskLoaded) return
        const inRoom = !!(room.alwaysAsk && room.alwaysAsk[me])
        if (inRoom !== !!this.state.alwaysAsk && this.alwaysAskWriting !== !!this.state.alwaysAsk) {
            this.alwaysAskWriting = !!this.state.alwaysAsk
            this.updateDuel({ [`alwaysAsk.${me}`]: !!this.state.alwaysAsk }).catch(() => { this.alwaysAskWriting = undefined })
        }
    }
    setAlwaysAsk = (on) => {
        AsyncStorage.setItem("always-ask", on ? "true" : "false").catch(() => { })
        this.setState({ alwaysAsk: on }, () => this.lastRoom && this.syncAlwaysAsk(this.lastRoom))
    }
    // A card on either side of the field, in a hand or a pile, by its id (the card an activation
    // names), or null.
    cardById = (id) => {
        if (id == null) return null
        for (const b of [this.state.hostBoard, this.state.guestBoard]) {
            if (!b) continue
            for (const slot of [...(b.m1 || []), ...(b.st || [])]) {
                const c = slot && slot.card ? slot.card : slot
                if (c && c.exists && c.id === id) return c
            }
            for (const key of ["graveyard", "banishedZone", "hand"]) {
                const c = (b[key] || []).find(x => x && x.id === id)
                if (c) return c
            }
        }
        return null
    }
    // Cards you can chain to your own Spell or Trap (server/shared/own-chain.js), offered as it's
    // activated. True when one was used (the boards changed).
    chainOwn = async (card, effect, self) => {
        const me = this.props.user.username
        let used = false
        const declined = new Set()
        for (;;) {
            const { thisBoard } = this.state
            const board = this.state[thisBoard]
            const option = ownChains({ card, self, board, room: this.roomNow(), me }).find(o => !declined.has(o.name))
            if (!option) return used
            const cost = option.name === "Serial Spell" ? "Discard your whole hand to use the same effect again" : "Discard 1 card, and it returns to its owner's hand when it's sent to the graveyard"
            if ((await this.askChoice(option.name, `Chain ${option.name} to ${card.name}? ${cost}.`, [`Chain ${option.name}`, "Don't Chain"])) !== 0) { declined.add(option.name); continue }
            let discard = null
            if (option.name !== "Serial Spell") {
                const options = (board.hand || []).map((c, index) => ({ key: `mine:hand:${index}`, card: c, side: "mine", zone: "hand", index })).filter(o => o.card)
                const keys = await this.pickCards({ title: option.name, question: "Discard which card?", options, n: 1, upTo: false })
                if (!keys) { declined.add(option.name); continue }
                discard = options.find(o => keys.includes(o.key)).card
            }
            const paid = payOwnChain({ board, option, self, discard })
            if (!paid) { declined.add(option.name); continue }
            await this.updateDuel({ [`${thisBoard}.st`]: paid.st, [`${thisBoard}.hand`]: paid.hand, [`${thisBoard}.graveyard`]: paid.graveyard, "duel.event": { by: me, kind: "effect", name: option.name, steps: [`Chained to ${card.name}`] } })
            await this.waitForRoom(s => (s[thisBoard].graveyard || []).some(c => c && sameCopy(c, option.card)), 3000)
            declined.add(option.name)
            used = true
            if (option.name === "Serial Spell") this.serialSpell = { card: { ...option.card, set: false }, effect: withoutCosts(effect) }
        }
    }
    // Cards that wait for what an effect targets (server/shared/quick-answers.js: Maiden with Eyes of Blue),
    // asked once its targets are picked, when the other player has one that could be used.
    askAimed = async (card, self, picks, step) => {
        const { duel, thisBoard, thatBoard } = this.state
        const aimed = picks.map(p => ({ key: copyKey(p.card), zone: p.zone, board: p.side === "mine" ? thisBoard : thatBoard }))
        const more = { aimed, ...(step.do === "move" && step.to === "hand" ? { aimedHand: true } : {}) }
        const pending = { by: this.props.user.username, board: thisBoard, kind: activationKind(card), name: card.name, id: card.id, ...uidOf(card), ...more }
        if (!duel || duel.result || !findActivationResponses({ board: this.state[thatBoard], duel, pending, room: this.roomNow() }).length) return null
        const names = picks.map(p => p.card.set ? "a face-down card" : p.card.name).join(", ")
        return this.askActivation(card, self, `it targets ${names}`, false, null, null, false, more)
    }
    askActivation = async (card, self, target, monstersOnly = false, summons = null, shut = null, mayAttack = false, more = {}) => {
        const { duel, thisBoard, opponent } = this.state
        if (!duel || duel.result || !opponent || unanswerable(card) || sealedBy(card, [this.state[thisBoard], this.state[this.state.thatBoard]])) return { negated: false }
        const at = Date.now()
        const pending = { by: this.props.user.username, board: thisBoard, kind: activationKind(card), ...(/Spell/.test(card.type || "") && card.race === "Normal" ? { normal: true } : {}), name: card.name, id: card.id, zone: self ? self.zone : null, index: self ? self.index : null, at, turn: duel.turn, ...more, ...(target ? { target } : {}), ...(monstersOnly ? { monstersOnly: true } : {}), ...(summons == null ? {} : { summons }), ...(shut && shut.length ? { shut } : {}), ...(mayAttack ? { mayAttack: true } : {}) }
        try { await this.updateDuel({ "duel.pendingActivation": pending, "duel.activationAnswer": null }) } catch (e) { return { negated: false } }
        const answered = s => !!(s.duel && s.duel.activationAnswer && s.duel.activationAnswer.at === at)
        // However long they take (no timer on an open window). It ends without an answer only when the
        // window was seen and is gone (the server answers every close; this is for one that didn't).
        let seen = false, gone = 0
        for (;;) {
            const d = this.state.duel
            // This screen was left (Pause Duel) with the window still open: the effect stops here, it
            // doesn't go on as if nobody had responded.
            if (this.closed) return new Promise(() => { })
            if (answered(this.state) || !d || d.result || d.startedAt !== duel.startedAt) break
            const p = d.pendingActivation
            if (p && (p.at === at || (p.chain || []).some(l => l && l.at === at))) { seen = true; gone = 0 }
            else if (seen && (gone = gone || Date.now()) && Date.now() - gone > 2500) return { negated: false, closed: true }
            await new Promise(r => setTimeout(r, 150))
        }
        return answered(this.state) ? this.state.duel.activationAnswer : { negated: false }
    }
    // Passing: the server resolves the Chain (server/shared/activation-responses.js applyChainRule).
    passActivation = async () => {
        const p = this.state.duel && this.state.duel.pendingActivation
        if (!p || this.state.answeringActivation) return
        const { duel, thisBoard } = this.state
        if (findActivationResponses({ board: this.state[thisBoard], duel, pending: p, room: this.roomNow() }).some(o => o.entry && o.entry.handTrap)) this.passedOnMaxx = { turn: duel.turn, seen: ((duel.did && duel.did.turn === duel.turn && duel.did[p.by]) || {}).specialEvents || 0 }
        this.setState({ answeringActivation: true })
        try { await this.updateDuel({ "duel.pendingActivation.passed": true }) }
        finally { this.setState({ answeringActivation: false }) }
    }
    // Responding: its costs are paid now and it becomes the top link, which the other player can
    // respond to in turn. A card the app doesn't carry out is only flipped face-up (a pass).
    // Chaining a Quick-Play Spell or a Trap: which effect, and its cost, both settled before it joins
    // the Chain. Nothing is written here. Returns { mine, choice, paid, tributed } or null (cancelled).
    payChainCosts = async (option, pending) => {
        const { thisBoard, thatBoard } = this.state
        const theirs = this.state[thatBoard], card = option.card, me = this.props.user.username
        const before = this.state[thisBoard]
        let mine = before
        const self = { side: "mine", zone: "spelltraps", index: option.from === "hand" ? null : option.index, id: card.id, card }
        const effects = chainEffects(card).map((effect, choice) => ({ effect, choice })).filter(e => chainPayable(e.effect, { mine, theirs, self }))
        if (!effects.length) { Alert.alert(card.name, "You can't pay for it, or there's nothing for it to target."); return null }
        const i = effects.length === 1 ? 0 : await this.askChoice(card.name, "Which effect?", effects.map(e => e.effect.steps.map(st => describeStep(st)).join(", then ")))
        if (i == null || !effects[i]) return null
        const { effect, choice } = effects[i]
        const costs = chainCosts(effect), paid = [], tributed = []
        if (costs.length) {
            const limited = this.limitProblem(card, effect, self)
            if (limited) { Alert.alert(card.name, limited); return null }
        }
        for (const step of costs) {
            if (step.do === "lp") {
                const lp = Number(mine.lifePoints) || 0
                const left = step.amount === "half" ? Math.ceil(lp / 2) : lp + step.amount
                mine = notePaid({ ...mine, lifePoints: left }, lp - left, this.state.duel.turn)
                continue
            }
            const options = candidates({ mine, theirs, step, self, source: card }).filter(o => !sameCopy(o.card, card))
            const keys = options.length < step.pick.n ? null : await this.pickCards({ title: card.name, question: describeStep(step), options, n: step.pick.n, upTo: false })
            if (!keys) return null
            const picks = options.filter(o => keys.includes(o.key)).map(o => ({ ...o }))
            mine = applyStep({ mine, theirs, step, picks, me, opponent: pending.by, turn: this.state.duel.turn, self, boardNames: { mine: thisBoard, theirs: thatBoard } }).mine
            paid.push(...picks.map(o => o.card))
            if (step.tribute) tributed.push(...picks.map(o => o.card).filter(c => c.user === me || !c.user))
        }
        // The Chain went on while you chose (or your field changed): what was picked may be gone.
        const now = this.state.duel && this.state.duel.pendingActivation
        if (!now || now.at !== pending.at || now.passed) { Alert.alert(card.name, "It's too late to chain it."); return null }
        if (costs.length && [thisBoard, thatBoard].some((b, k) => JSON.stringify(this.state[b]) !== JSON.stringify(k ? theirs : before))) { Alert.alert(card.name, "The field changed while you were choosing. Try again."); return null }
        return { mine: costs.length ? mine : this.state[thisBoard], choice, paid, tributed }
    }
    useActivationResponse = async (option) => {
        const { duel, thisBoard } = this.state
        const p = duel && duel.pendingActivation
        if (!p || this.state.answeringActivation) return
        const me = this.props.user.username
        let discard = null
        let banish = null
        const entry = option.entry
        // "that would destroy a card on the field": the app doesn't check it, so the player does.
        if (entry && entry.judged && (await this.askChoice(option.card.name, `This can only be used against an activation ${entry.judged}. Does ${p.name} do that?`, ["Yes", "No"])) !== 0) return
        if (entry && entry.discard) {
            const hand = withoutOne(this.state[thisBoard].hand, option.card).filter(c => c && discardFits(c, entry.discard))
            const question = entry.discard === "Spell" ? "Discard which Spell?" : entry.discard.cardKind ? "Discard which card?" : typeof entry.discard === "object" ? `Send which ${entry.discard.race} monster with it?` : "Discard which card?"
            const i = await this.askChoice(option.card.name, question, hand.map(c => c.name))
            if (i == null || i < 0 || !hand[i]) return
            discard = hand[i]
        }
        let tribute = null
        if (entry && entry.tribute) {
            const opts = tributeOptions(this.state[thisBoard], entry, option.card).filter(o => !(entry.purge && discard && sameCopy(o.card, discard)))
            const i = opts.length === 1 || entry.tribute.all ? 0 : await this.askChoice(option.card.name, entry.purge ? "Discard which other card?" : entry.tribute.to ? `${entry.tribute.to === "hand" ? "Return" : entry.tribute.to === "banished" ? "Banish" : entry.tribute.to === "faceDown" ? "Turn face-down" : "Send"} which card?` : "Tribute which monster?", opts.map(o => o.card.name))
            if (i == null || i < 0 || !opts[i]) return
            tribute = opts[i].card
        }
        if (entry && entry.banishFromGY) {
            const options = banishOptions(this.state[thisBoard], entry).map(({ c, i }) => ({ key: `gy:${i}:${c.id}`, card: c, zone: "graveyard", index: i, side: "mine" }))
            const keys = await this.pickCards({ title: option.card.name, question: `Banish ${entry.banishFromGY} cards from your graveyard`, options, n: entry.banishFromGY, upTo: false })
            if (!keys) return
            banish = options.filter(o => keys.includes(o.key)).map(o => o.card.id)
        }
        // Iron Core Luster, Snake Deity's Command: the card in your hand that your opponent is shown.
        let shownNow = {}
        if (entry && entry.showHas) {
            const fits = (this.state[thisBoard].hand || []).filter((c, i, all) => c && matchesFilter(c, entry.handHas) && all.findIndex(x => x && x.name === c.name) === i)
            const i = fits.length < 2 ? 0 : await this.askChoice(option.card.name, "Show your opponent which card?", fits.map(c => c.name))
            if (i == null || i < 0 || !fits[i]) return
            shownNow = this.shownWrite([fits[i]], `revealed for ${option.card.name}`)
        }
        // A Quick-Play Spell or a Trap chained: face-up in its zone (one from the hand goes to a free
        // Spell & Trap Zone), carried out when the Chain resolves down to it. Not while an effect of
        // yours is being carried out on this screen (it would have to wait for itself).
        // An effect that waits for an activation (quick-answers.js): its card stays where it is (a Set Trap
        // is turned face-up), and it's carried out when the Chain resolves down to it.
        if (option.generic && option.quick != null) {
            if (this.runningEffect) return Alert.alert(option.card.name, "Finish the effect you're carrying out first.")
            this.setState({ answeringActivation: true })
            try {
                const fields = { "duel.pendingActivation": linkFor({ option, by: me, board: thisBoard, turn: duel.turn, under: p }) }
                if (!option.from) {
                    const st = [...this.state[thisBoard].st]
                    st[option.index] = { ...option.card, exists: true, set: false, user: me }
                    fields[`${thisBoard}.st`] = st
                }
                await this.updateDuel(fields)
            } catch (e) {
                Alert.alert(`Couldn't use ${option.card.name}`, e.message)
            } finally { this.setState({ answeringActivation: false }) }
            return
        }
        if (option.generic) {
            if (this.runningEffect) return Alert.alert(option.card.name, "Finish the effect you're carrying out first.")
            const chosen = await this.payChainCosts(option, p)
            if (!chosen) return
            const board = chosen.mine
            const st = [...board.st]
            let index = option.index
            let hand = board.hand
            if (option.from === "hand") {
                index = [1, 2, 3, 4, 5].find(z => vacant(st[z]))
                if (index == null) return Alert.alert(option.card.name, "You have no free Spell & Trap Zone.")
                hand = board.hand.filter(c => !(c && sameCopy(c, option.card)))
            }
            st[index] = { ...option.card, exists: true, set: false, user: me }
            this.setState({ answeringActivation: true })
            try {
                const link = linkFor({ option: { ...option, from: "st", index, choice: chosen.choice, paid: chosen.paid.map(paidCard) }, by: me, board: thisBoard, turn: duel.turn, under: p })
                this.chainTributes = chosen.tributed.length ? { at: link.at, cards: chosen.tributed } : null
                await this.writeBoards({ ...board, st, hand }, this.state[this.state.thatBoard], { mine: this.state[thisBoard], theirs: this.state[this.state.thatBoard] }, { "duel.pendingActivation": link, ...(chosen.paid.length ? { "duel.missedTiming": { ids: chosen.paid.map(c => c.id), uids: chosen.paid.map(copyKey), at: Date.now(), source: { name: option.card.name, type: option.card.type, attribute: option.card.attribute, race: option.card.race } } } : {}) })
            } catch (e) {
                Alert.alert(`Couldn't use ${option.card.name}`, e.message)
            } finally { this.setState({ answeringActivation: false }) }
            return
        }
        this.setState({ answeringActivation: true })
        try {
            const paid = payResponse({ option, responder: this.state[thisBoard], discard, banish, tribute, turn: duel.turn })
            const fields = { ...shownNow }
            for (const key of ["m1", "st", "hand", "graveyard", "banishedZone", "lifePoints"]) fields[`${thisBoard}.${key}`] = paid[key]
            if (option.entry) fields["duel.pendingActivation"] = linkFor({ option, by: me, board: thisBoard, turn: duel.turn, under: p })
            else fields["duel.pendingActivation.passed"] = true
            await this.updateDuel(fields)
            if (!option.entry) Alert.alert(option.card.name, "It's face-up now. Carry out its effect by hand.")
        } finally { this.setState({ answeringActivation: false }) }
    }
    // ---- answering a Summon (server/shared/summon-responses.js) ----
    // While your own Summon waits for an answer, your next move waits too.
    // The other player is deciding on an effect, or carrying one out (duel.resolving, by their
    // screen; a mark older than 2 minutes is ignored): you move on once they're done.
    waitingOnOpponent = () => {
        const duel = this.state.duel
        const rival = this.state.host === this.props.user.username ? this.state.opponent : this.state.host
        const saving = duel && !duel.result && choosingInstead(this.roomNow(), rival)
        if (saving) {
            this.showNotice(`Waiting for ${rival} to choose what goes instead of ${saving.card.name}`)
            return true
        }
        const r = duel && !duel.result && duel.resolving
        if (!r || r.by === this.props.user.username || Date.now() - (Number(r.at) || 0) > 120000) return false
        this.showNotice(r.deciding ? `Waiting for ${r.by} to decide on ${r.name || "an effect"}` : `Waiting for ${r.by} to finish ${r.name || "their effect"}`)
        return true
    }
    waitingOnSummon = () => {
        const duel = this.state.duel
        const chain = duel && !duel.result && duel.pendingActivation
        const p = (duel && !duel.result && duel.pendingSummon) || (chain && chain.summon)
        if (!p || p.by !== this.props.user.username) return false
        Alert.alert("Waiting for a response", `Your opponent can respond to your Summon of ${p.summons.map(s => s.name).join(", ")} first.`)
        return true
    }
    passSummon = async () => {
        if (this.state.answeringSummon) return
        this.setState({ answeringSummon: true })
        try { await this.updateDuel({ "duel.pendingSummon": null, "duel.event": { by: this.props.user.username, kind: "noSummonResponse" } }) }
        finally { this.setState({ answeringSummon: false }) }
    }
    // Using a response: its costs are paid now and it starts a Chain the summoner can answer; the
    // server resolves it (server/shared/activation-responses.js applyChainRule).
    useSummonResponse = async (option) => {
        const { duel, thisBoard } = this.state
        const pending = duel && duel.pendingSummon
        if (!pending || this.state.answeringSummon) return
        if (option.generic) return this.useCardOnSummon(option, pending)
        const entry = option.entry
        // A condition the app doesn't check ("while you control a Level 7 or higher Normal Monster"): the player does.
        if (entry && entry.judged && (await this.askChoice(option.card.name, `This can only be used ${entry.judged}. Is that so?`, ["Yes", "No"])) !== 0) return
        let tribute = null
        let discard = null
        if (entry && entry.tribute) {
            const opts = summonTributeOptions(this.state[thisBoard], entry, option.card)
            const i = opts.length === 1 || entry.tribute.all ? 0 : await this.askChoice(option.card.name, entry.tribute.to === "banished" ? "Banish which Fusion Monster?" : "Tribute which monster?", opts.map(o => o.card.name))
            if (i == null || i < 0 || !opts[i]) return
            tribute = opts[i].card
        }
        if (entry && entry.discard) {
            const opts = summonDiscardOptions(this.state[thisBoard], entry, option.card)
            const i = opts.length === 1 ? 0 : await this.askChoice(option.card.name, "Discard which card?", opts.map(o => o.card.name))
            if (i == null || i < 0 || !opts[i]) return
            discard = opts[i].card
        }
        // Void Trap Hole: 1 of the monsters Summoned together.
        let picked = null
        if (entry && entry.pickOne) {
            const fits = pending.summons.filter(s => summonFits(entry, s))
            const i = fits.length < 2 ? 0 : await this.askChoice(option.card.name, "Negate and destroy which monster?", fits.map(s => s.name))
            if (i == null || i < 0 || !fits[i]) return
            picked = copyKey(fits[i])
        }
        this.setState({ answeringSummon: true })
        try {
            const me = this.props.user.username
            const paid = paySummonResponse({ option, responder: this.state[thisBoard], discard, tribute })
            const fields = {}
            for (const key of ["st", "m1", "graveyard", "banishedZone", "lifePoints", "hand"]) fields[`${thisBoard}.${key}`] = paid[key]
            fields["duel.pendingSummon"] = null
            if (option.entry) fields["duel.pendingActivation"] = summonLink({ option, by: me, board: thisBoard, pending, turn: duel.turn, picked })
            else fields["duel.event"] = { by: me, kind: "summonResponse", name: option.card.name, destroyed: [] }
            await this.updateDuel(fields)
            if (!option.entry) Alert.alert(option.card.name, "It's face-up now. Carry out its effect by hand.")
        } finally { this.setState({ answeringSummon: false }) }
    }
    // A Set Quick-Play Spell or Trap with no Summon wording (Super Polymerization): the Summon's
    // window closes and the card is carried out as if used from the field. Cancelled before it was
    // used, the window comes back.
    useCardOnSummon = async (option, pending) => {
        if (this.runningEffect) return Alert.alert(option.card.name, "Finish the effect you're carrying out first.")
        const { index } = option, { fromHand, ...card } = option.card
        // Traptrix Atrax, Condemned Maiden: a card from the hand goes to its zone first.
        if (fromHand) {
            const now = this.state[this.state.thisBoard]
            await this.writeBoards(placeFromHand(now, option.card, index), this.state[this.state.thatBoard], { mine: now, theirs: this.state[this.state.thatBoard] })
        }
        const mine = this.state[this.state.thisBoard], theirs = this.state[this.state.thatBoard]
        const self = this.selfOf(card, ["st", index])
        const effects = chainEffects(card).filter(e => chainPayable(e, { mine, theirs, self }))
        const i = effects.length === 1 ? 0 : await this.askChoice(card.name, "Which effect?", effects.map(e => e.steps.map(st => describeStep(st)).join(", then ")))
        if (i == null || !effects[i]) return
        const limited = this.limitProblem(card, effects[i], self)
        if (limited) return Alert.alert(card.name, limited)
        this.setState({ answeringSummon: true })
        try {
            await this.updateDuel({ "duel.pendingSummon": null, "duel.resolving": { by: this.props.user.username, name: card.name, at: Date.now() } })
            await this.runEffect(card, effects[i], self)
            const now = this.state.duel, slot = this.state[this.state.thisBoard].st[index]
            const unused = slot && (slot.card || slot)
            if (now && !now.result && !now.pendingSummon && !now.pendingActivation && now.turn === pending.turn && unused && unused.exists && unused.set && sameCopy(unused, card)) await this.updateDuel({ "duel.pendingSummon": pending })
        } catch (error) {
            Alert.alert(`Couldn't use ${card.name}`, error.message)
        } finally { this.setState({ answeringSummon: false }) }
    }
    // ---- battle ----
    // Your monster can declare an attack: your turn, your Battle Phase, face-up Attack Position.
    canDeclareAttack = (zoneLocation) => {
        const { duel, thisBoard } = this.state
        if (this.promptMinimized()) return false
        if (!duel || duel.result || duel.pendingAttack || duel.pendingSummon || duel.turnPlayer !== this.props.user.username || duel.phase !== "battle") return false
        if (!zoneLocation || zoneLocation[0] !== "m1") return false
        return canAttack(this.state[thisBoard].m1[zoneLocation[1]])
    }
    // The opponent's side of the field is the top 12/32 of the screen.
    isOverOpponent = (pageY) => pageY < (this.rootOffset ? this.rootOffset.y : 0) + Dimensions.get("window").height * 12 / 32
    setAttackHover = (attackHover) => this.setState({ attackHover })
    declareAttack = (zoneLocation) => this.waitingOnOpponent() ? null : this.setState({ battle: { attackerIndex: zoneLocation[1] }, attackHover: false })
    // What the cards' own text says against this attack (shared/restrictions.js), for BattleDialog.
    attackProblemsFor = (targetIndex) => {
        const { battle, thisBoard, thatBoard, duel } = this.state
        if (!battle) return []
        const target = targetIndex == null ? null : this.statCard(thatBoard, targetIndex)
        // Choosing again after a replay: this attack is in duel.attacks already.
        const attacks = [...((duel && duel.attacks) || [])]
        if (battle.replay && attacks.includes(battle.attackerIndex)) attacks.splice(attacks.lastIndexOf(battle.attackerIndex), 1)
        return attackProblems({ attacker: this.statCard(thisBoard, battle.attackerIndex), attackerIndex: battle.attackerIndex, target, mine: this.state[thisBoard], theirs: this.state[thatBoard], turn: duel && duel.turn, duel: duel && { ...duel, attacks } })
    }
    // A question with a few answers: resolves to the chosen index, or null for Cancel.
    // Whether one of the duel's own pop-ups is on screen (a Modal). On iOS an alert opened while a
    // Modal is still closing is dropped without a word, and its question never gets an answer: so
    // askChoice waits until a moment after the last one closed (componentDidUpdate notes when).
    dialogShown = (s, { exceptAttack = false } = {}) => {
        const me = this.props.user.username
        const d = (s.duel && !s.duel.result && s.duel) || {}
        return !!((d.pendingActivation && d.pendingActivation.by !== me) || (d.pendingSummon && d.pendingSummon.by !== me)
            || (!exceptAttack && d.pendingAttack && ((d.pendingAttack.by !== me && !["replay", "own"].includes(d.pendingAttack.status)) || d.pendingAttack.status === "damageStep"))
            || s.reveal || s.searched || s.actionPick || s.namePick || s.equipPick || s.boostPick || s.examinePopupVisible || s.mainDeckPopupVisible || s.graveyardPopupVisible
            || s.banishedZonePopupVisible || s.extraDeckPopupVisible)
    }
    componentDidUpdate(prevProps, prevState) {
        const { host, opponent } = this.state
        if (host !== prevState.host || opponent !== prevState.opponent) setDuelPlayers(this, [host, opponent, this.props.user.username])
        if (this.dialogShown(prevState) && !this.dialogShown(this.state)) this.dialogClosedAt = Date.now()
        if (!prevState.promptsQueued && this.state.promptsQueued && this.dialogShown(this.state)) this.responseHiddenAt = Date.now()
        if (this.state.duel !== prevState.duel) { this.noteDrawRefused(prevState.duel); this.noteNudge(prevState.duel) }
        if (this.state.minimizedPrompt && !this.promptMinimized()) this.setState({ minimizedPrompt: null })
    }
    // ---- "View the Board": a prompt put aside while you look around ----
    // The amber button in the turn box opens it again, and the next prompt opens by itself. Until you
    // answer you can read cards and piles but not move: the prompt is about the board as it is now.
    openPrompt = (s = this.state) => openPrompt({ duel: s.duel, me: this.props.user.username, choicePick: s.choicePick, queued: s.promptsQueued })
    promptMinimized = () => !!this.state.minimizedPrompt && this.state.minimizedPrompt === this.openPrompt()
    minimizePrompt = () => {
        this.setState({ minimizedPrompt: this.openPrompt() })
        this.showNotice(`Tap ${this.state.choicePick ? "Answer" : "Respond"} in the turn box to go back`)
    }
    restorePrompt = () => this.setState({ minimizedPrompt: null, examinePopupVisible: false })
    // For every way to make a move: true, and says why, while a prompt is put aside.
    reviewing = () => {
        if (!this.promptMinimized()) return false
        this.showNotice(`${this.state.choicePick ? "Answer" : "Respond"} first, then make your move`)
        return true
    }
    // ---- one window at a time: the card reveal and the response questions ----
    // On iOS, closing a window also closes any window opened on top of it, and React isn't told: a
    // response question opened over the card reveal disappeared for good when the reveal was
    // closed, and the attack waited forever. So only one of them is on screen at a time: the one
    // that's up stays up, and the other waits until it has closed (and a moment more, for iOS to
    // finish closing it).
    responseWanted = () => {
        const d = this.state.duel
        if (!d || this.state.promptsQueued) return false
        return !!(d.pendingAttack || (!d.result && (d.pendingActivation || d.pendingSummon)))
    }
    // The duel's other windows (a card's details, a pile, a picker): a response window opened over
    // one of them, or while it closes, can be dropped by iOS without a word. It waits until they've
    // closed, like the card reveal.
    otherWindowOpen = () => {
        const s = this.state
        return !!(s.examinePopupVisible || s.mainDeckPopupVisible || s.graveyardPopupVisible || s.banishedZonePopupVisible || s.extraDeckPopupVisible || s.actionPick || s.namePick || s.equipPick || s.boostPick)
    }
    // Whether a response window is waiting for this player's answer.
    responseForMe = () => {
        const d = this.state.duel
        const me = this.props.user.username
        if (!d || d.result) return false
        return !!((d.pendingSummon && d.pendingSummon.by !== me) || (d.pendingActivation && d.pendingActivation.by !== me) || (d.pendingAttack && d.pendingAttack.by !== me && !["replay", "own"].includes(d.pendingAttack.status)))
    }
    // "Show the response window" (the turn box): opens it again, in case iOS lost it.
    reopenResponse = () => {
        this.windowUp = null
        this.windowWas = null
        this.windowFreeAt = 0
        this.setState(st => ({ responseKey: (st.responseKey || 0) + 1, examinePopupVisible: false, reveal: null, searched: null }))
    }
    frontWindow = () => {
        const now = Date.now()
        // A question or picker (the prompt queue), or another of the duel's windows: the reveal and the
        // response windows step aside until it has closed. (Creature Swap's reveal opened together
        // with its picker; iOS dropped the reveal, and every response window waited behind it.)
        if (this.state.promptsQueued || this.otherWindowOpen()) {
            this.windowUp = null
            this.windowWas = null
            this.otherWasOpen = true
            return null
        }
        if (this.otherWasOpen) {
            this.otherWasOpen = false
            this.windowFreeAt = Math.max(this.windowFreeAt || 0, now + 650)
            clearTimeout(this.windowTimer)
            this.windowTimer = setTimeout(() => this.forceUpdate(), 700)
        }
        if (this.windowUp === "reveal" && !this.state.reveal) this.windowUp = null
        if (this.windowUp === "searched" && !this.state.searched) this.windowUp = null
        if (this.windowUp === "response" && !this.responseWanted()) this.windowUp = null
        if (this.windowWas && !this.windowUp) {
            this.windowWas = null
            this.windowFreeAt = now + 650
            clearTimeout(this.windowTimer)
            this.windowTimer = setTimeout(() => this.forceUpdate(), 700)
        }
        if (!this.windowUp && now >= (this.windowFreeAt || 0)) {
            if (this.state.reveal) this.windowUp = "reveal"
            else if (this.state.searched) this.windowUp = "searched"
            else if (this.responseWanted()) this.windowUp = "response"
        }
        if (this.windowUp) this.windowWas = this.windowUp
        return this.windowUp
    }
    dialogsSettled = () => this.waitForRoom(() => Date.now() - (this.dialogClosedAt || 0) > 700, 3000)
    askChoice = async (title, message, answers) => {
        await this.dialogsSettled()
        return this.askChoiceNow(title, message, answers)
    }
    // Declaring a card name: picked from a list (NamePickDialog): names given, or found by search.
    askName = async (props) => {
        await this.dialogsSettled()
        return this.prompt(() => new Promise(resolve => this.setState({ namePick: { ...props, resolve } })), () => this.setState({ namePick: null }))
    }
    endNamePick = (name) => {
        const pick = this.state.namePick
        this.setState({ namePick: null })
        if (pick) pick.resolve(name)
    }
    // Every card name, for Mind Crush (the card library's search), A to Z among the matches.
    searchNames = async (text) => {
        const { data } = await searchCards({ name: text, limit: 40 })
        const names = [...new Set(Object.values(data || {}).map(c => c && c.name).filter(Boolean))]
        return names.map(name => ({ name }))
    }
    askChoiceNow = (title, message, answers, more = {}) => this.prompt(() => new Promise(resolve => this.setState({ choicePick: { title, message, answers, ...more, resolve } })), () => this.setState({ choicePick: null }))
    endChoice = (i) => {
        const pick = this.state.choicePick
        this.setState({ choicePick: null })
        if (pick) pick.resolve(i)
    }
    // A monster's own way to Special Summon itself from where it is, with a cost the app can
    // carry out: Hieratic Dragon of Su (Tribute 1 "Hieratic" monster), the Dragon Rulers
    // (banish 2 cards from the hand or graveyard). zone: hand, graveyard or banished.
    ownSummonEffect = (card, zone) => effectsUsableFrom(card, zone).find(e => {
        const last = e.steps[e.steps.length - 1]
        return last && last.do === "move" && last.pick && last.pick.self && last.to === "field" && (e.steps.some(st => st.cost) || e.needs || e.boardNeeds)
    }) || null
    // Placing a monster on the field from the hand by "Special Summon", or by dragging it out of a
    // pile, is a Special Summon: by its own effect (its cost is paid), or by another card's effect.
    // Returns "own" (the effect has been started), "place" or null (cancelled).
    chooseSpecialSummon = async (card, from) => {
        const pile = { hand: "hand", graveyard: "graveyard", banished: "banished cards", deck: "Deck" }[from]
        const own = this.ownSummonEffect(card, from)
        if (own && (own.needs || (own.boardNeeds && !own.steps.some(st => st.cost)))) {
            // A condition instead of a cost (Dark Armed Dragon; Archlord Kristya's "exactly 4 Fairy
            // monsters in your GY"): checked, then the monster is placed.
            const problem = needsProblem(own, this.state[this.state.thisBoard]) || boardNeedsProblem(own, this.state[this.state.thisBoard], this.state[this.state.thatBoard], card)
            if (problem) {
                const i = await this.askChoice(`Special Summon ${card.name}?`, `${problem}\n\nChoose Another Card's Effect only if a different card Special Summons it.`, ["Another Card's Effect"])
                return i === 0 ? "place" : null
            }
            card.byOwnEffect = (this.state.duel && this.state.duel.turn) || true
            return "place"
        }
        if (own) {
            const steps = own.steps.map(describeStep).join(", then ")
            const i = await this.askChoice(`Special Summon ${card.name}`, `By its own effect: ${steps}.\n\nChoose Another Card's Effect only if a different card Special Summons it.`, ["Pay the Cost", "Another Card's Effect"])
            if (i === null) return null
            if (i === 0) {
                // (From the Deck: Familiar-Possessed - Aussa, Metalzoa.)
                const self = from === "deck" ? { side: "mine", zone: "deck", index: 0, id: card.id, card } : this.selfOf(card, null)
                if (!self) return null
                this.runEffect(card, own, self)
                return "own"
            }
            return "place"
        }
        if (from === "hand") return "place"
        const xyz = isXyzMonster(card) ? " An Xyz Monster comes back without materials." : ""
        const i = await this.askChoice(`Special Summon ${card.name}?`, `Moving a monster out of your ${pile} onto the field is a Special Summon, which needs a card effect (Monster Reborn and the like).${xyz} Place it only if one does.`, ["Place It"])
        return i === 0 ? "place" : null
    }
    // Light checking for summons: explains what the card's text says, and asks.
    confirmSummon = async (card, how, from, by = null) => {
        const { thisBoard, thatBoard, duel } = this.state
        const problems = [...summonProblems(card, { how, from, by, using: by ? { name: by } : null, boards: [this.state[thisBoard], this.state[thatBoard]], duel, username: this.props.user.username }),
            ...lockProblems(this.roomNow(), this.props.user.username, { kind: how === "set" ? "set" : how === "special" ? "special" : "normal", card, from, ...(by ? { using: { name: by } } : {}) })]
        if (!problems.length) return true
        const word = how === "set" ? "Set" : how === "special" ? "Special Summon" : "Normal Summon"
        return (await this.askChoice(`${word} anyway?`, problems.join(" "), [`${word} Anyway`])) === 0
    }
    // Declare the attack; the defender decides whether it resolves (answerAttack on their side).
    attack = async (targetIndex) => {
        const { battle, thisBoard, thatBoard, duel } = this.state
        if (!battle) return
        this.setState({ battle: null })
        // They may have started deciding on an effect while this was open (Gorz, after the last attack).
        if (this.waitingOnOpponent()) return
        // The attack goes on after a replay (server/shared/attack-replay.js): nothing is paid again.
        if (battle.replay) {
            const now = duel && duel.pendingAttack
            if (!now || now.by !== this.props.user.username || now.status !== "replay") return
            const card = targetIndex == null ? null : this.state[thatBoard].m1[targetIndex]
            if (targetIndex != null && !(card && card.exists)) return
            return this.updateDuel(chosenAgain(now, card ? { index: targetIndex, card } : null)).catch(error => Alert.alert("Couldn't attack", error.message))
        }
        const me = this.props.user.username
        const attacker = this.statCard(thisBoard, battle.attackerIndex)
        const target = targetIndex == null ? null : this.state[thatBoard].m1[targetIndex]
        const targetName = target ? (target.set ? "a face-down monster" : target.name) : null
        // Toll, Gravekeeper's Servant: what declaring an attack costs (server/shared/lasting-rules.js).
        const costs = attackCosts({ mine: this.state[thisBoard], theirs: this.state[thatBoard], attacker })
        const paid = {}
        if (costs.length) {
            const others = [1, 2, 3, 4, 5].map(i => ({ index: i, card: (z => (z && z.card ? z.card : z))(this.state[thisBoard].m1[i]) })).filter(x => x.card && x.card.exists && x.index !== battle.attackerIndex)
            const spellTraps = [1, 2, 3, 4, 5, 6].map(i => ({ index: i, card: (z => (z && z.card ? z.card : z))((this.state[thisBoard].st || [])[i]) })).filter(x => x.card && x.card.exists)
            const race = attackCostTotal(costs).race
            const tributes = others.filter(x => !race || (!x.card.set && x.card.race === race))
            const problem = attackCostProblem(costs, { lifePoints: this.state[thisBoard].lifePoints, deckCount: (this.state.mainDeck || []).length, others: tributes.length, cards: others.length + spellTraps.length })
            if (problem) return Alert.alert("Can't attack", problem)
            if ((await this.askChoice("Pay to attack?", `To declare this attack, ${attackCostWords(costs)}.`, ["Pay and Attack"])) !== 0) return
            const total = attackCostTotal(costs)
            if (total.tribute) {
                const options = tributes.map(x => ({ key: `mine:monsters:${x.index}`, card: x.card, side: "mine", zone: "monsters", index: x.index }))
                const keys = await this.pickCards({ title: attacker.name, question: "Tribute 1 monster to attack:", options, n: 1, upTo: false })
                if (!keys || !keys.length) return
                const mine = this.state[thisBoard], theirs = this.state[thatBoard]
                const r = applyStep({ mine, theirs, step: { do: "move", pick: { from: ["monsters"], side: "mine", filter: {}, n: 1 }, to: "graveyard", cost: true, tribute: true }, picks: options.filter(o => keys.includes(o.key)), me, opponent: this.props.user.username === this.state.host ? this.state.opponent : this.state.host, turn: duel && duel.turn })
                await this.writeBoards(r.mine, r.theirs, { mine, theirs })
            }
            // Mist Valley Falcon: a card you control goes back to the hand.
            if (total.bounce) {
                const options = [...others.map(x => ({ ...x, zone: "monsters" })), ...spellTraps.map(x => ({ ...x, zone: "spelltraps" }))].map(x => ({ key: `mine:${x.zone}:${x.index}`, card: x.card, side: "mine", zone: x.zone, index: x.index }))
                const keys = await this.pickCards({ title: attacker.name, question: "Return 1 card you control to the hand to attack:", options, n: 1, upTo: false })
                if (!keys || !keys.length) return
                const mine = this.state[thisBoard], theirs = this.state[thatBoard]
                const r = applyStep({ mine, theirs, step: { do: "move", pick: { from: ["monsters", "spelltraps"], side: "mine", filter: {}, n: 1 }, to: "hand", cost: true }, picks: options.filter(o => keys.includes(o.key)), me, opponent: this.props.user.username === this.state.host ? this.state.opponent : this.state.host, turn: duel && duel.turn, boardNames: { mine: thisBoard, theirs: thatBoard } })
                await this.writeBoards(r.mine, r.theirs, { mine, theirs })
            }
            if (total.mill) await this.deckOp("mill", { count: total.mill }).catch(() => { })
            if (total.lp) paid[`${thisBoard}.lifePoints`] = Math.max(0, (Number(this.state[thisBoard].lifePoints) || 0) - total.lp)
        }
        // Number 39: Utopia and Utopia Roots: "any player's monster", so your own attack too. They answer the attack only if it goes on.
        const roots = this.ownAttackStopper(battle.attackerIndex)
        const stops = roots && (await this.askChoice(roots.card.name, `Detach 1 material to negate ${attacker.name}'s attack${roots.card.name === "Number 39: Utopia Roots" && /XYZ/i.test(attacker.type || "") ? ` and gain ${500 * (Number(attacker.level) || 0)} ATK` : ""}?`, ["Attack", "Negate My Attack"])) === 1
        // Meklord Factory: your own card for the monster you attack, used while the attack waits.
        const trap = stops || targetIndex == null ? null : ownAttackTraps(this.roomNow(), { me, board: thisBoard, targetIndex }).find(t => this.momentUsable(t.card, t.effect, t.self))
        const sprung = trap ? await this.askChoice(trap.card.name, `Use it as you attack ${targetName}? ${trap.effect.steps.map(describeStep).join(", then ")}.`, ["Attack", `Use ${trap.card.name}`]) : 0
        if (trap && sprung !== 0 && sprung !== 1 && !costs.length) return // Cancel: no attack (once its cost is paid, it goes on)
        const springs = !!trap && sprung === 1
        try {
            await this.updateDuel({
                ...paid,
                "duel.pendingAttack": {
                    by: me, status: stops || springs ? "own" : "declared",
                    attackerIndex: battle.attackerIndex, attackerId: attacker.id, attackerName: attacker.name, attackerAtk: attacker.atk,
                    targetIndex: targetIndex == null ? null : targetIndex, targetId: target ? target.id : null, targetName,
                },
                "duel.battle": { by: me, attacker: attacker.name, target: targetName },
                "duel.attacks": [...((duel && duel.attacks) || []), battle.attackerIndex],
            })
            if (stops) {
                await this.waitForRoom(s => !!(s.duel && s.duel.pendingAttack), 3000)
                await this.runEffect(roots.card, roots.effect, roots.self)
                const still = (this.roomNow().duel || {}).pendingAttack
                if (still && still.by === me && still.status === "own") await this.updateDuel({ "duel.pendingAttack.status": "declared" })
            }
            if (springs) {
                await this.waitForRoom(s => !!(s.duel && s.duel.pendingAttack), 3000)
                await this.runEffect(trap.card, trap.effect, trap.self)
                const after = this.roomNow(), still = (after.duel || {}).pendingAttack
                if (still && still.by === me && still.status === "own") {
                    const there = ((after[thatBoard] || {}).m1 || [])[targetIndex], left = there && there.card ? there.card : there
                    // The monster is gone: you choose again, or call the attack off.
                    await this.updateDuel(left && left.exists && sameCopy(left, target) ? { "duel.pendingAttack.status": "declared" } : replayWrite(me, targetName))
                }
            }
        } catch (error) {
            Alert.alert("Couldn't declare the attack", error.message)
        }
    }
    // Your face-up monster that can negate any player's attack (Number 39: Utopia, Utopia Roots), with the effect that does it.
    ownAttackStopper = (attackerIndex) => {
        const mine = this.state[this.state.thisBoard], from = ((mine && mine.m1) || [])[attackerIndex], attacking = from && from.card ? from.card : from
        if (!attacking) return null
        for (let index = 1; index <= 5; index++) {
            const slot = ((mine && mine.m1) || [])[index], card = slot && slot.card ? slot.card : slot
            if (!card || !card.exists || card.set || card.negated || !["Number 39: Utopia", "Number 39: Utopia Roots"].includes(card.name) || !(card.xyzMaterials || []).length) continue
            const found = parseActions(card).effects.find(e => e.steps.some(s => s.do === "negateAttack")), self = { side: "mine", zone: "monsters", index, id: card.id, card, battled: { side: "mine", zone: "monsters", index: attackerIndex, id: attacking.id, ...uidOf(attacking) } }
            if (!found) continue
            const effect = { ...found, whenText: null, steps: found.steps.map(s => (s.pick && s.pick.battled ? { do: "choose", pick: { ...s.pick, side: "mine" } } : s)) }
            if (!this.limitProblem(card, effect, self)) return { card, effect, self }
        }
        return null
    }
    // Bait Doll chose this Set card of yours: it's revealed, then a Trap is activated, or destroyed at the wrong time.
    carryBait = async (index, key) => {
        const board = this.state.thisBoard, me = this.props.user.username
        const slot = ((this.roomNow()[board] || {}).st || [])[index], card = slot && slot.card ? slot.card : slot
        if (!card || !card.exists || !card.set || copyKey(card) !== key) return
        const now = this.roomNow(), up = { ...card, set: false }, self = { side: "mine", zone: "spelltraps", index, id: card.id, card: up }
        const flipped = [...now[board].st]
        flipped[index] = up
        const trap = /Trap/.test(card.type || "")
        const judged = trap ? baited(up, { mine: { ...now[board], st: flipped }, theirs: now[this.state.thatBoard], duel: now.duel, user: me, self, mainDeck: this.state.mainDeck, extraDeck: this.state.extraDeck }) : null
        const what = !trap ? "it isn't a Trap Card, so it stays face-down" : !judged ? "its timing is wrong, so it's destroyed" : "it's activated"
        const said = { "duel.event": { by: me, kind: "effect", name: "Bait Doll", steps: [`Reveal ${card.name}: ${what}`] } }
        if (!trap) return this.updateDuel(said)
        await this.updateDuel({ [`${board}.st`]: flipped, ...said })
        await this.waitForRoom(s => { const c = s[board].st[index]; const k = c && c.card ? c.card : c; return !!(k && k.exists && !k.set) }, 3000)
        if (judged && judged.effect) await this.runEffect(up, { ...judged.effect, noResponse: true }, self)
        // At the wrong time, or its player closed its question: it doesn't stay face-up.
        const after = this.roomNow(), left = after[board].st[index], here = left && left.card ? left.card : left
        if (here && here.exists && sameCopy(here, card) && (!judged || leavesAfterUse(here))) {
            const mine = after[board], theirs = after[this.state.thatBoard]
            const r = applyStep({ mine, theirs, step: { do: "move", to: "graveyard", ...(judged ? {} : { destroy: true }), pick: { from: ["spelltraps"], side: "mine", filter: {}, n: 1 } }, picks: [{ ...self, key: `mine:spelltraps:${index}`, card: here }], me, opponent: me === this.state.host ? this.state.opponent : this.state.host, turn: after.duel && after.duel.turn })
            await this.writeBoards(r.mine, r.theirs, { mine, theirs })
        }
    }
    // The pending attack's monsters as they are now (the attacker may have left the field).
    pendingAttackCards = () => {
        const { duel, host, opponent } = this.state
        const pending = duel && duel.pendingAttack
        if (!pending) return {}
        const attackerBoard = pending.by === host ? "hostBoard" : "guestBoard"
        const defenderBoard = attackerBoard === "hostBoard" ? "guestBoard" : "hostBoard"
        const there = (board, index, id) => {
            const card = index == null ? null : this.state[board] && this.state[board].m1[index]
            // With its current ATK/DEF, so the preview and the result count Equip Spells, Field Spells and the like.
            // A face-down target is flipped by the attack, so it's worked out as face-up (and stays marked set).
            if (!(card && card.exists && isIt(card, id))) return null
            if (!card.set) return this.statCard(board, index)
            const room = this.roomNow()
            const flipped = { ...room, [board]: { ...room[board], m1: room[board].m1.map((c, i) => (i === index ? { ...c, set: false } : c)) } }
            return { ...withCurrentStats(flipped, board, index), set: true }
        }
        let attacker = there(attackerBoard, pending.attackerIndex, pending.attackerUid ?? pending.attackerId)
        let target = there(defenderBoard, pending.targetIndex, pending.targetUid ?? pending.targetId)
        // Effects that count only in this battle (Skyscraper, Metalmorph...), for the preview and the result.
        // A direct attack too (Cyberdark Edge, Elemental HERO Rampart Blaster: half its ATK).
        if (attacker && (target || pending.targetIndex == null)) {
            const b = battleStats(this.roomNow(), { attackerBoard, attackerIndex: pending.attackerIndex, defenderBoard, targetIndex: pending.targetIndex, targetSet: !!(target && target.set) })
            if (b.attacker) attacker = b.attacker
            if (b.target) target = b.target
        }
        return { pending, attackerBoard, defenderBoard, defenderName: pending.by === host ? opponent : host, attacker, target }
    }
    // The defender uses a card against the pending attack (see server/shared/attack-responses.js).
    // A listed card's effect is carried out; any other card is only moved (flipped, discarded,
    // banished), and the defender finishes it by hand, then continues or stops the attack.
    useResponse = async (picked) => {
        const me = this.props.user.username
        let option = picked
        let { pending, attackerBoard, defenderBoard } = this.pendingAttackCards()
        if (!pending || this.state.answeringAttack) return
        // Jetroid: a Trap from the hand goes to its zone first.
        if (option.card.fromHand) {
            const b = placeFromHand(this.state[defenderBoard], option.card, option.index)
            await this.updateDuel({ [`${defenderBoard}.st`]: b.st, [`${defenderBoard}.hand`]: b.hand })
            const { fromHand, ...placed } = option.card
            option = { ...option, card: placed }
            ;({ pending, attackerBoard, defenderBoard } = this.pendingAttackCards())
            if (!pending) return
        }
        // A card the app carries out (Sakuretsu Armor, Mirror Force): activating it starts a Chain.
        // It's turned face-up, your opponent may respond to it (Trap Jammer, Book of Moon), then
        // it resolves.
        let attackOver = false
        const declared = pending
        const boards = { attackerBoard, defenderBoard }
        if (option.entry) {
            const card = { ...option.card, set: false }
            const zone = option.from === "st" ? "spelltraps" : option.from === "m1" ? "monsters" : option.from
            this.setState({ answeringAttack: true })
            let answer = { negated: false }
            try {
                if (option.from === "st") {
                    const st = [...this.state[defenderBoard].st]
                    st[option.index] = card
                    await this.updateDuel({ [`${defenderBoard}.st`]: st, "duel.event": { by: me, kind: "responded" } })
                }
                answer = await this.askActivation(card, { zone, index: option.index }, aimOf(option.entry, pending.attackerName))
                await this.waitForRoom(s => !(s.duel && s.duel.pendingActivation), 3000)
            } finally { this.setState({ answeringAttack: false }) }
            const toGraveyard = async (extra = {}) => {
                const b = this.state[defenderBoard]
                const fields = { ...extra }
                const gone = { ...card, exists: false, set: false, defensePosition: false }
                const slot = option.from === "st" ? b.st[option.index] : null
                const here = slot && slot.card ? slot.card : slot
                if (here && here.exists && sameCopy(here, card)) {
                    const st = [...b.st]
                    st[option.index] = { card: { defenseMode: false, exists: false } }
                    Object.assign(fields, { [`${defenderBoard}.st`]: st, [`${defenderBoard}.graveyard`]: [...b.graveyard, gone] })
                } else if (option.from === "hand" && b.hand.some(c => c && sameCopy(c, card))) {
                    Object.assign(fields, { [`${defenderBoard}.hand`]: b.hand.filter(c => !(c && sameCopy(c, card))), [`${defenderBoard}.graveyard`]: [...b.graveyard, gone] })
                }
                if (Object.keys(fields).length) await this.updateDuel(fields).catch(() => { })
            }
            if (answer.negated) return toGraveyard()
            pending = this.state.duel && this.state.duel.pendingAttack
            ;({ attackerBoard, defenderBoard } = boards)
            const now = pending && this.state[attackerBoard] && this.state[attackerBoard].m1[pending.attackerIndex]
            const attacker = now && now.card ? now.card : now
            attackOver = !pending || !attacker || !attacker.exists || !isIt(attacker, pending.attackerUid ?? pending.attackerId) || !canAttack(attacker)
            if (attackOver && aimsAtAttacker(option.entry)) {
                // The attack is over before it resolved (Book of Moon turned the attacker face-down):
                // a card that does something to "the attacking monster" does nothing.
                const events = [{ by: me, kind: "fizzled", name: card.name }]
                if (pending) events.push({ by: me, kind: "stopped" })
                return toGraveyard({ "duel.event": events, ...(pending ? { "duel.pendingAttack": null } : {}) })
            }
            // Mirror Force and the like still resolve with the attack over (then it ends).
            if (!pending) pending = declared
            option = { ...option, card }
        }
        const { duel } = this.state
        // A set Spell/Trap or a face-up monster the app has no attack rule for, but whose effect it
        // can carry out (Enemy Controller): flipped face-up here, then used like any other time
        // (costs, targets, "until the End Phase", and a Quick-Play Spell to the graveyard after).
        const zone = option.from === "st" ? "spelltraps" : option.from === "m1" ? "monsters" : null
        const runsEffect = !option.entry && !option.trick && zone && effectsUsableFrom(option.card, zone).length > 0
        // Battle Fader: its text doesn't name a position, so you choose.
        if (option.entry && option.entry.after === "summonDefense") option = { ...option, position: (await this.askChoice(option.card.name, "Special Summon it in:", ["Defense Position", "Attack Position"])) === 1 ? "attack" : "defense" }
        const r = applyResponse({ option, defender: this.state[defenderBoard], attacker: this.state[attackerBoard], pending, defenderName: me, attackerName: pending.by, turn: duel.turn, attackerBoardName: attackerBoard })
        const fields = {}
        for (const [name, board] of [[defenderBoard, r.defender], [attackerBoard, r.attacker]]) {
            for (const key of ["m1", "st", "hand", "graveyard", "banishedZone", "lifePoints"]) {
                if (JSON.stringify(board[key]) !== JSON.stringify(this.state[name][key])) fields[`${name}.${key}`] = board[key]
            }
        }
        const events = []
        if (pending.status !== "responding" && !(picked.entry && picked.from === "st")) events.push({ by: me, kind: "responded" })
        // A set card that stays face-up is logged as activated already; one that left at once isn't.
        const leftAtOnce = option.from === "st" && !(r.defender.st[option.index] && r.defender.st[option.index].exists && !r.defender.st[option.index].set)
        // A set card turned face-up when it was activated is logged already.
        if (!runsEffect && (option.from !== "st" || leftAtOnce) && !(picked.entry && picked.from === "st")) events.push({ by: me, kind: "usedCard", name: option.card.name, from: option.from })
        if (r.replaced.length) events.push({ by: me, kind: "spared", lines: r.replaced })
        if (r.stop || r.attackerGone || attackOver) {
            fields["duel.pendingAttack"] = null
            if (this.state.duel && this.state.duel.pendingAttack) events.push({ by: me, kind: r.attackerGone ? "attackerGone" : "stopped" })
        } else {
            fields["duel.pendingAttack.status"] = "responding"
            if (Object.keys(r.modifiers).length) fields["duel.pendingAttack.modifiers"] = { ...(pending.modifiers || {}), ...r.modifiers }
        }
        if (r.endBattle && duel.phase === "battle") fields["duel.phase"] = "main2"
        fields["duel.event"] = events
        this.setState({ answeringAttack: true })
        try {
            await this.updateDuel(fields)
            for (let i = 0; i < r.draw; i++) await this.drawCard("effect")
            // Spirit Force: "then you can add 1 ... from your Graveyard to your hand".
            if (r.then) await this.runEffect(option.card, { text: r.then.say, steps: [r.then], timing: { turn: null }, noResponse: true }, null)
        } catch (error) {
            Alert.alert(`Couldn't use ${option.card.name}`, error.message)
            this.setState({ answeringAttack: false })
            return
        }
        this.setState({ answeringAttack: false })
        if (runsEffect) {
            const where = [option.from, option.index]
            const card = option.from === "st" ? { ...option.card, set: false } : option.card
            this.useCardEffect(card, where)
        }
    }
    // The defender's (or, to call it off, the attacker's) answer to the pending attack.
    answerAttack = async (kind, triedMust = false) => {
        const me = this.props.user.username
        const { pending, attackerBoard, defenderBoard, attacker, target } = this.pendingAttackCards()
        if (!pending || this.state.answeringAttack) return
        // Their monster would be destroyed, and they're choosing what goes instead: the attack waits.
        if (choosingInstead(this.roomNow(), pending.by === me ? this.pendingAttackCards().defenderName : pending.by)) return this.waitingOnOpponent()
        if (kind === "again") return this.waitingOnOpponent() ? null : this.setState({ battle: { attackerIndex: pending.attackerIndex, replay: true } })
        const done = (eventKind) => ({ "duel.pendingAttack": null, "duel.event": { by: me, kind: eventKind } })
        // You have a monster now that you didn't when they attacked directly: they choose again.
        const replay = pending.by !== me && (kind === "noResponse" || kind === "continue") && !!attacker && canAttack(attacker) && replayNeeded(pending, this.state[defenderBoard])
        // The defender's monster's effects that must be used before damage (Yubel, Reflect Bounder):
        // carried out first, then the answer goes on with the board they leave.
        if (pending.by !== me && !triedMust && !replay && !["respond", "cancel", "stopped", "manual"].includes(kind)) {
            const must = damageStepOptions(this.roomNow(), "defender").find(o => o.trick.mandatory)
            if (must) {
                await this.useBattleEffect(must, "defender")
                for (let i = 0; i < 20 && damageStepOptions(this.roomNow(), "defender").some(o => o.key === must.key); i++) await new Promise(r => setTimeout(r, 150))
                await new Promise(r => setTimeout(r, 600))
                return this.answerAttack(kind, true)
            }
        }
        let fields
        if (replay) fields = replayWrite(me)
        else if (kind === "respond") fields = { "duel.pendingAttack.status": "responding", "duel.event": { by: me, kind: "responded" } }
        else if (kind === "cancel") fields = done("cancelled")
        else if (kind === "stopped" || kind === "manual") fields = done(kind)
        else if (!attacker || !canAttack(attacker)) fields = done("attackerGone")
        else if (pending.targetIndex != null && !target) fields = done("targetGone")
        else if (kind !== "damage" && pending.by !== me && !pending.noDamageStep && findBattleTricks(this.roomNow(), "attacker").length) {
            // The attacking player has a card they could use in the Damage Step: they go next.
            fields = {
                "duel.pendingAttack.status": "damageStep",
                "duel.event": [{ by: me, kind: kind === "continue" ? "continued" : "noResponse" }, { by: pending.by, kind: "damageStep" }],
            }
        } else {
            // No response, or continuing after a response: work it out from the board as it is now.
            const eventKind = kind === "damage" ? null : kind === "continue" ? "continued" : "noResponse"
            fields = {
                ...battleWrite({
                    boards: { mine: this.state[attackerBoard], theirs: this.state[defenderBoard] },
                    boardNames: { mine: attackerBoard, theirs: defenderBoard },
                    owners: { mine: pending.by, theirs: this.pendingAttackCards().defenderName },
                    attackerIndex: pending.attackerIndex,
                    targetIndex: pending.targetIndex,
                    result: applyModifiers(resolveBattle(attacker, target, { attackerBoard: this.state[attackerBoard], defenderBoard: this.state[defenderBoard], turn: this.state.duel && this.state.duel.turn }), { ...lockModifiers(this.state.duel, { attacker: pending.by, defender: this.pendingAttackCards().defenderName }), ...(pending.modifiers || {}) }),
                }),
                "duel.pendingAttack": null,
                ...(eventKind ? { "duel.event": { by: me, kind: eventKind } } : {}),
            }
        }
        this.setState({ answeringAttack: true })
        try {
            await this.updateDuel(fields)
        } catch (error) {
            Alert.alert("Couldn't answer the attack", error.message)
        }
        this.setState({ answeringAttack: false })
    }
    // A Damage Step card (Honest, Battle Fusion, Rush Recklessness...): see server/shared/battle-tricks.js.
    // The battling monster's own effect for before damage (Yubel, Paladin of White Dragon, Neo-Spacian
    // Grand Mole: server/shared/battle-tricks.js damageStepOptions): recorded as used for this battle,
    // then carried out like any effect, with the other monster as "the monster it battled".
    useBattleEffect = async (option, role) => {
        if (this.usingBattleEffect) return
        // Still there (not used already, the battle still on).
        if (!damageStepOptions(this.roomNow(), role).some(o => o.key === option.key)) return
        this.usingBattleEffect = true
        try {
            const fields = { ...battleEffectUsedWrite(this.roomNow(), option) }
            const { pending } = this.pendingAttackCards()
            if (role === "defender" && pending && pending.status !== "responding") fields["duel.pendingAttack.status"] = "responding"
            await this.updateDuel(fields)
            await this.runEffect(option.card, option.trick.effect, option.self)
        } catch (error) {
            Alert.alert(`Couldn't use ${option.card.name}`, error.message)
        } finally { this.usingBattleEffect = false }
    }
    // One that must be used (no "You can": Yubel, Reflect Bounder, Cameraclops): as soon as the
    // battle reaches it, on its owner's screen.
    runMandatoryBattleEffects = (room) => {
        const pending = room.duel && room.duel.pendingAttack
        if (!pending || this.usingBattleEffect) return
        const me = this.props.user.username
        const role = pending.by === me ? "attacker" : "defender"
        // The attacker's come in the Damage Step, after the defender has answered (the defender's when
        // they answer the attack: answerAttack).
        if (role !== "attacker" || pending.status !== "damageStep") return
        // An effect took either monster away (Paladin of White Dragon destroyed the target): the
        // attack ends (answerAttack says which is gone).
        const row = (b, i) => { const slot = room[b] && room[b].m1 && room[b].m1[i]; return slot && slot.card ? slot.card : slot }
        const mineB = room.host === me ? "hostBoard" : "guestBoard", theirB = mineB === "hostBoard" ? "guestBoard" : "hostBoard"
        const atk = row(mineB, pending.attackerIndex), tgt = pending.targetIndex == null ? null : row(theirB, pending.targetIndex)
        if (!(atk && atk.exists && isIt(atk, pending.attackerUid ?? pending.attackerId)) || (pending.targetIndex != null && !(tgt && tgt.exists && isIt(tgt, pending.targetUid ?? pending.targetId)))) {
            setTimeout(() => this.answerAttack("damage"), 400)
            return
        }
        const option = damageStepOptions(room, role).find(o => o.trick.mandatory)
        if (option) setTimeout(() => this.useBattleEffect(option, role), 300)
    }
    useTrick = async (option) => {
        const me = this.props.user.username
        const { pending } = this.pendingAttackCards()
        if (!pending || this.state.answeringAttack) return
        const role = pending.by === me ? "attacker" : "defender"
        if (option.trick && option.trick.battleEffect) return this.useBattleEffect(option, role)
        const r = useBattleTrick(this.roomNow(), role, option, me)
        if (!r) return
        const { duel } = this.state
        const fields = { "duel.boosts": [...((duel && duel.boosts) || []), ...r.boosts], "duel.event": [r.event] }
        for (const key of ["hand", "st", "graveyard"]) if (r.board[key]) fields[`${r.boardName}.${key}`] = r.board[key]
        Object.assign(fields, r.writes || {})
        if (role === "defender" && pending.status !== "responding") {
            fields["duel.pendingAttack.status"] = "responding"
            fields["duel.event"].unshift({ by: me, kind: "responded" })
        }
        this.setState({ answeringAttack: true })
        try {
            await this.updateDuel(fields)
        } catch (error) {
            Alert.alert(`Couldn't use ${option.card.name}`, error.message)
        }
        this.setState({ answeringAttack: false })
    }
    surrender = () => this.act({ type: "surrender" }, () => this.updateDuel({ "duel.surrender": this.props.user.username })).catch(error => Alert.alert("Couldn't surrender", error.message))
    // The Deck popup's cards in draw order (the top-left card is the next draw), or alphabetical
    // again. Your opponent sees in the duel log that you looked.
    toggleDrawOrder = async () => {
        if (this.state.showDrawOrder) return this.setState({ showDrawOrder: false, deckDrawOrder: null, pileGridPage: 0 })
        try {
            const result = await this.deckOp("get", { order: "draw" })
            this.setState({ showDrawOrder: true, deckDrawOrder: (result && result.drawOrder) || null, pileGridPage: 0 })
        } catch (error) {
            Alert.alert("Couldn't show the draw order", error.message)
        }
    }
    // One pile popup's cards as a paged grid (see pileGridLayout). The graveyard and banished
    // cards go most recent first; the Deck alphabetically, or in draw order when that's on.
    renderPileGrid = (cards, location, renderCard) => {
        const { width, height } = Dimensions.get("window")
        const g = pileGridLayout()
        const latestFirst = location === "SendToGraveyard" || location === "SendToBanishedZone"
        const drawOrder = location === "MainDeckView" && this.state.showDrawOrder && this.state.deckDrawOrder
        const list = drawOrder ? this.state.deckDrawOrder : latestFirst ? [...(cards || [])].reverse() : (cards || [])
        const pages = []
        for (let i = 0; i < list.length; i += g.perPage) pages.push(list.slice(i, i + g.perPage))
        const page = Math.min(this.state.pileGridPage || 0, Math.max(0, pages.length - 1))
        const hidden = this.state.dragBegin || this.state.inDreamState
        const count = location === "ExtraDeckView" ? Math.max(0, list.length - 1) : list.length
        return (
            <>
                <FlatList
                    data={pages}
                    keyExtractor={(_, i) => String(i)}
                    renderItem={({ item: onPage, index: pageIndex }) => (
                        <View style={{ width, height, paddingTop: g.top, paddingHorizontal: g.padX, flexDirection: "row", flexWrap: "wrap", alignContent: "flex-start" }}>
                            {onPage.map((card, i) => (
                                <View key={`${pageIndex}-${i}`} style={{ width: g.w, height: g.h, marginRight: i % g.cols === g.cols - 1 ? 0 : g.gap, marginBottom: g.gap }}>
                                    {renderCard({ item: card, size: { width: g.w, height: g.h } })}
                                </View>
                            ))}
                        </View>
                    )}
                    // The list covers the whole screen, so a card dragged out of it onto the board stays
                    // visible (a scrolling list hides whatever is drawn outside it).
                    style={{ position: "absolute", left: 0, top: 0, height, width }}
                    horizontal={true}
                    pagingEnabled={true}
                    showsHorizontalScrollIndicator={false}
                    // While a card is being dragged the list mustn't scroll: a scroll taking the touch
                    // is what interrupts the drag.
                    scrollEnabled={!this.state.dragBegin}
                    scrollEventThrottle={50}
                    onScroll={(e) => {
                        const now = Math.round(e.nativeEvent.contentOffset.x / width)
                        if (now !== (this.state.pileGridPage || 0)) this.setState({ pileGridPage: now })
                    }}
                />
                <View pointerEvents="box-none" style={{ position: "absolute", top: TOP_INSET + 6, left: 0, right: 0, height: PILE_GRID_HEADER, flexDirection: "row", alignItems: "center", paddingHorizontal: g.pad, opacity: hidden ? 0 : 1 }}>
                    <Text style={{ color: this.state.popupFontColor, fontWeight: "700", fontSize: 16 }}>{PILE_TITLES[location]}</Text>
                    <Text style={{ color: colors.textMuted, marginLeft: 8, flex: 1 }}>{count} {count === 1 ? "card" : "cards"}{pages.length > 1 ? `  ·  page ${page + 1} of ${pages.length}` : ""}</Text>
                    {location === "MainDeckView" && (
                        <RNTouchableOpacity onPress={this.toggleDrawOrder} hitSlop={8}>
                            <Text style={{ color: colors.accent, fontWeight: "600" }}>{this.state.showDrawOrder ? "Alphabetical" : "Show draw order"}</Text>
                        </RNTouchableOpacity>
                    )}
                </View>
                {!list.length && !hidden && (
                    <Text pointerEvents="none" style={{ position: "absolute", top: g.top + 24, left: 0, right: 0, textAlign: "center", color: colors.textMuted }}>No cards</Text>
                )}
            </>
        )
    }
    // The pile popups have no drop targets of their own any more (a card is moved by dragging it to
    // the board, or with the tap menu), so there's nothing to register or light up.
    storePopupZoneLocations = () => { }
    clearPopupZoneBackgrounds = () => { }
    storeZoneLocations = () => {
        let zones = []
        for (let i = 1; i < 6; i++) {
            this[`_m1${i}`].measure((x, y, width, height, pageX, pageY) => {
                zones.push(zoneFromMeasure(["m1", i], { x: pageX, y: pageY + height }, width, height, pageX, pageY))
            })
            this[`_st${i}`].measure((x, y, width, height, pageX, pageY) => {
                zones.push(zoneFromMeasure(["st", i], { x: pageX, y: pageY + height }, width, height, pageX, pageY))
            })
        }
        this[`_cancel0`].measure((x, y, width, height, pageX, pageY) => {
            zones.push(zoneFromMeasure(["cancel", 0], { x: pageX + width / 2, y: pageY + height / 2 }, width, height, pageX, pageY))
        })
        this[`_banishedZone0`].measure((x, y, width, height, pageX, pageY) => {
            zones.push(zoneFromMeasure(["banishedZone", 0], { x: pageX, y: pageY + height }, width, height, pageX, pageY))
        })
        this[`_graveyard0`].measure((x, y, width, height, pageX, pageY) => {
            zones.push(zoneFromMeasure(["graveyard", 0], { x: pageX, y: pageY + height }, width, height, pageX, pageY))
        })
        this[`_st6`].measure((x, y, width, height, pageX, pageY) => {
            zones.push(zoneFromMeasure(["st", 6], { x: pageX + width / 2, y: pageY + height / 2 }, width, height, pageX, pageY))
        })
        this[`_mainDeck0`].measure((x, y, width, height, pageX, pageY) => {
            zones.push(zoneFromMeasure(["mainDeck", 0], { x: pageX + width / 2, y: pageY + height / 2 }, width, height, pageX, pageY))
        })
        this[`_extraDeck0`].measure((x, y, width, height, pageX, pageY) => {
            zones.push(zoneFromMeasure(["extraDeck", 0], { x: pageX + width / 2, y: pageY + height / 2 }, width, height, pageX, pageY))
        })
        this.setState({ coords: zones })
    }
    // The card being dragged out of the hand is drawn in an overlay above the whole screen.
    // Drawn inside the hand's scrolling list, phones cut it off at the list's edges.
    dragPosition = new Animated.ValueXY()
    rootOffset = { x: 0, y: 0 }
    measureRoot = () => {
        if (this.rootView && this.rootView.measureInWindow) {
            this.rootView.measureInWindow((x, y) => { this.rootOffset = { x: x || 0, y: y || 0 } })
        }
    }
    moveDraggedCard = (pageX, pageY) => {
        this.dragPosition.setValue({ x: pageX - this.rootOffset.x - DRAGGED_CARD_WIDTH / 2, y: pageY - this.rootOffset.y - DRAGGED_CARD_HEIGHT - LIFT_GAP })
    }
    beginCardDrag = (item, pageX, pageY) => {
        this.moveDraggedCard(pageX, pageY)
        this.setState({ draggedCard: item })
    }
    endCardDrag = () => {
        this.setState({ draggedCard: null })
    }
    // No LayoutAnimation here: on the new React Native renderer it animated every view that
    // changed in the same update, and could leave the board's zones squashed flat. The
    // "Return to Hand" picture already fades in by itself.
    toggleHandZone = () => {
        this.setState(s => ({ dragBegin: !s.dragBegin, dragZones: null }))
    }
    // A drag has really begun (not a tap): light the zones the card can go to until it's let go.
    startDrag = (card, from, at) => {
        this.closeCardForDrag()
        const board = this.myBoard()
        this.setState({ dragZones: new Set(legalZones({ card, from, at, board, mine: card.user === undefined || card.user === this.props.user.username })) })
    }
    raiseSelectedZone = ([zone, idx]) => {
        setNativeProps(this[`_${zone}${idx}`], {
            zIndex: 100,
        });
    }
    lowerSelectedZone = ([zone, idx]) => {
        setNativeProps(this[`_${zone}${idx}`], {
            zIndex: 0,
        });
    }
    highlightClosestZone = ([zone, idx]) => {
        if ((this.state.mainDeckPopupVisible && this.state.inDreamState) || (this.state.graveyardPopupVisible && this.state.inDreamState) || (this.state.banishedZonePopupVisible && this.state.inDreamState) || (this.state.extraDeckPopupVisible && this.state.inDreamState) || (this.state[this.state.thisBoard].requestingAccessToGraveyard.approved && this.state.inDreamState)) {
            this.clearZoneBackgrounds()
        } else if (this.state.mainDeckPopupVisible || this.state.graveyardPopupVisible || this.state.banishedZonePopupVisible || this.state.extraDeckPopupVisible || this.state[this.state.thisBoard].requestingAccessToGraveyard.approved) {
            this.clearPopupZoneBackgrounds()
        } else {
            this.clearZoneBackgrounds()
        }
        if (zone !== "cancel") {
            setNativeProps(this[`_${zone}${idx}`], {
                backgroundColor: "rgba(0, 243, 255, 0.28)",
            });
        }
    }
    clearZoneBackgrounds = () => {
        for (let i = 1; i < 6; i++) {
            setNativeProps(this[`_m1${i}`], {
                backgroundColor: "transparent",
            });
            setNativeProps(this[`_st${i}`], {
                backgroundColor: "transparent"
            });
        }
        setNativeProps(this[`_st6`], {
            backgroundColor: "transparent"
        });
        setNativeProps(this[`_cancel0`], {
            backgroundColor: "transparent"
        });
        setNativeProps(this[`_banishedZone0`], {
            backgroundColor: "transparent"
        });
        setNativeProps(this[`_graveyard0`], {
            backgroundColor: "transparent"
        });
        setNativeProps(this[`_mainDeck0`], {
            backgroundColor: "transparent"
        });
        setNativeProps(this["_extraDeck0"], {
            backgroundColor: "transparent"
        })
    }
    // tapped: { set, askPosition } when it was chosen in the card's window instead of dragged there.
    manageCardInPopup = async (startLocation, endLocation, card, tapped = {}) => {
        if (this.reviewing()) return
        let { thisBoard, thatBoard } = this.state
        let boardCopy = { ...this.state[thisBoard] }

        let startBoardCopy;
        let endBoardCopy;
        let startBoard;
        let endBoard;
        if (this.state[thisBoard].requestingAccessToGraveyard.approved) {
            startBoardCopy = { ...this.state[thatBoard] }
            endBoardCopy = { ...this.state[thisBoard] }
            startBoard = thatBoard
            endBoard = thisBoard
        } else {
            startBoardCopy = { ...this.state[thisBoard] }
            endBoardCopy = startBoardCopy
            startBoard = thisBoard
            endBoard = startBoard
        }



        let types = { "SendToBanishedZone": "banishedZone", "SendToGraveyard": "graveyard", "MainDeckView": "mainDeck", "ExtraDeckView": "extraDeck" }
        let [startCardZone, startCardIndex] = startLocation
        let [endCardZone, endCardIndex] = endLocation
        console.log(startLocation, "=>>>>", endLocation)
        if (startCardZone === "ExtraDeckView" && endCardZone === "MainDeckView") return
        if (startCardZone === "ExtraDeckView" && endCardZone === "cancel") {
            return this.toggleExtraDeckPopup()
        }
        if (startCardZone === endCardZone) return
        if (this.props.user.username !== card.user && (endCardZone === "graveyard" || endCardZone === "mainDeck" || endCardZone === "extraDeck" || endCardZone === "banishedZone")) {
            return this.toggleAppropriateZone(startCardZone)
        }
        if (startCardZone in types) {
            if (types[startCardZone] === endCardZone) {
                return this.toggleAppropriateZone(startCardZone)
            }
        }
        if (endCardZone in types) {
            if (endCardZone === types[endCardZone]) {
                return this.toggleAppropriateZone(startCardZone)
            }
        }
        //attempt to escape fuction if end card zone is invalid 
        if (endCardZone === "extraDeck" && !(isExtraDeckCard(card)) || endCardZone === "mainDeck" && (isExtraDeckCard(card))) {
            this.toggleAppropriateZone(startCardZone)
            return console.log("bad request!")
        }

        // An Xyz Monster dropped from the Extra Deck, a graveyard or the banished zone onto one of
        // your monsters starts an Xyz Summon with that monster as the first material. On an empty
        // zone it asks first (below).
        // A Synchro Monster dropped from the Extra Deck onto one of your Monster Zones starts a Synchro
        // Summon: choose the Tuner and non-Tuners to send to the graveyard.
        if (startCardZone === "ExtraDeckView" && endCardZone === "m1" && isSynchroMonster(card) && endBoard === thisBoard) {
            this.toggleAppropriateZone(startCardZone)
            return this.beginSynchroSummon(card, endCardIndex)
        }
        const xyzSources = { ExtraDeckView: "extraDeck", SendToGraveyard: "graveyard", SendToBanishedZone: "banishedZone" }
        if ((startCardZone in xyzSources) && endCardZone === "m1" && isXyzMonster(card) && endBoard === thisBoard && endBoardCopy.m1[endCardIndex] && endBoardCopy.m1[endCardIndex].exists) {
            this.toggleAppropriateZone(startCardZone)
            return this.beginXyzSummon(card, endCardIndex, { from: xyzSources[startCardZone], board: startBoard })
        }
        // Contact Fusion (XYZ-Dragon Cannon, the Neos Fusions, the Gladiator Beast Fusions): its
        // materials on your field are banished or shuffled into the Deck, no Polymerization.
        if (startCardZone === "ExtraDeckView" && endCardZone === "m1" && endBoard === thisBoard && contactFusion(card)) {
            const found = contactMaterials(card, this.state[thisBoard])
            if (found && found.picks) {
                this.toggleAppropriateZone(startCardZone)
                return this.contactFusionSummon(card, endCardIndex, found)
            }
        }
        // An Xyz or Fusion Monster dropped from the Extra Deck onto an empty zone has no materials:
        // say how it's Summoned, and place it only if the player says a card effect allows it.
        if (startCardZone === "ExtraDeckView" && endCardZone === "m1" && endBoard === thisBoard && (isXyzMonster(card) || /Fusion/.test(card.type || ""))) {
            const xyz = isXyzMonster(card)
            const how = xyz
                ? `An Xyz Summon needs its materials (${xyzRequirement(card).text || "the monsters its text names"}). Drop ${card.name} onto one of your face-up monsters to choose them.`
                : `A Fusion Summon needs its materials and a card like Polymerization: use that card's effect to choose them.`
            if ((await this.askChoice(`Summon ${card.name} without materials?`, `${how} Place it anyway only if a card effect Summons it.`, ["Place Anyway"])) !== 0) {
                return this.toggleAppropriateZone(startCardZone)
            }
        }
        // A monster dragged onto a Monster Zone from a pile is Special Summoned: check its text.
        const summonFrom = { MainDeckView: "deck", SendToGraveyard: "graveyard", SendToBanishedZone: "banished", ExtraDeckView: "extraDeck" }[startCardZone]
        // Out of your own Deck, graveyard or banished cards: by its own effect, or say a card effect does it.
        if (summonFrom && summonFrom !== "extraDeck" && endCardZone === "m1" && endBoard === thisBoard && startBoard === thisBoard && /Monster/.test(card.type || "")) {
            const way = await this.chooseSpecialSummon(card, summonFrom)
            if (way !== "place") return this.toggleAppropriateZone(startCardZone)
        }
        if (summonFrom && endCardZone === "m1" && /Monster/.test(card.type || "") && !(await this.confirmSummon(card, "special", summonFrom))) {
            return this.toggleAppropriateZone(startCardZone)
        }
        if ((endCardZone === "m1" || endCardZone === "st") && !(await this.confirmReplace(endBoardCopy[endCardZone][endCardIndex]))) {
            return this.toggleAppropriateZone(startCardZone)
        }
        // Placed from the Extra Deck by a card effect.
        if (startCardZone === "ExtraDeckView" && endCardZone === "m1") {
            const position = await this.askPosition(card.name)
            if (!position) return this.toggleAppropriateZone(startCardZone)
            card.defensePosition = position === "defense"
        } else if (tapped.askPosition && endCardZone === "m1") {
            const position = await this.askPosition(card.name)
            if (!position) return this.toggleAppropriateZone(startCardZone)
            card.defensePosition = position === "defense"
        }
        if (tapped.set && endCardZone === "st") {
            if (!(await this.confirmSetCard(card))) return this.toggleAppropriateZone(startCardZone)
            card.set = true
            if (this.state.duel) card.setTurn = this.state.duel.turn
        }
        if (startCardZone === "MainDeckView") {
            await this.deckOp("take", { pile: "mainDeck", id: card.id, uid: card.uid })
        } else if (startCardZone === "SendToGraveyard") {
            let graveyard = startBoardCopy["graveyard"]
            removeFirst(graveyard, e => sameCopy(e, card));
            await alterBoard({ location: [startBoard, "graveyard"], zone: graveyard, hostUsername: this.state.hostedBy })
        } else if (startCardZone === "SendToBanishedZone") {
            let banishedZone = startBoardCopy["banishedZone"]
            removeFirst(banishedZone, e => sameCopy(e, card));
            await alterBoard({ location: [startBoard, "banishedZone"], zone: banishedZone, hostUsername: this.state.hostedBy })
        } else if (startCardZone === "ExtraDeckView") {
            await this.deckOp("take", { pile: "extraDeck", id: card.id, uid: card.uid })
        }
        if (endCardZone === "SendToBanishedZone" || endCardZone === "SendToGraveyard") {
            startBoardCopy[types[endCardZone]] = [...startBoardCopy[types[endCardZone]], card] //update Locally
            await alterBoard({ location: [startBoard, types[endCardZone]], zone: startBoardCopy[types[endCardZone]], hostUsername: this.state.hostedBy })
        } else if (endCardZone === "m1" || endCardZone === "st") {
            console.log("end card zone === m1 or st")
            card.exists = true
            if (endBoardCopy[endCardZone][endCardIndex].exists) {
                let existingCard = endBoardCopy[endCardZone][endCardIndex]
                existingCard.exists = false
                existingCard.set = false
                existingCard.defensePosition = false
                endBoardCopy["graveyard"] = [...endBoardCopy["graveyard"], existingCard]
                await alterBoard({ location: [endBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: endBoardCopy["graveyard"] })
            }
            endBoardCopy[endCardZone][endCardIndex] = card
            await alterBoard({ location: [endBoard, endCardZone], hostUsername: this.state.hostedBy, zone: endBoardCopy[endCardZone] })
            this.toggleAppropriateZone(startCardZone)
        } else if (endCardZone === "graveyard" || endCardZone === "banishedZone" || endCardZone === "cancel") {
            card.exists = false
            card.set = false
            card.defensePosition = false
            if (endCardZone === "cancel") endCardZone = "hand"
            if (endCardZone === "hand" && isExtraDeckCard(card)) {
                await this.putInDeck("extraDeck", card)
            } else {
                endBoardCopy[endCardZone] = [...endBoardCopy[endCardZone], card] //update Locally
                await alterBoard({ location: [endBoard, endCardZone], zone: endBoardCopy[endCardZone], hostUsername: this.state.hostedBy })
            }
            this.toggleAppropriateZone(startCardZone)
        } else if (endCardZone === "MainDeckView" || endCardZone === "mainDeck") {

            if (isExtraDeckCard(card)) {
                await this.putInDeck("extraDeck", card)
            } else {
                await this.putInDeck("mainDeck", card)
            }
            if (endCardZone === "mainDeck") {
                this.toggleAppropriateZone(startCardZone)
            }
        } else if (endCardZone === "extraDeck") {
            if (isExtraDeckCard(card)) {
                await this.putInDeck("extraDeck", card)
                this.toggleAppropriateZone(startCardZone)
            }
        } else if (endCardZone === "linkZone") {
            if (this.state.linkZones[endCardIndex].exists) {
                let existingCard = this.state.linkZones[endCardIndex]
                existingCard.exists = false
                existingCard.set = false
                existingCard.defensePosition = false
                endBoardCopy["graveyard"] = [...endBoardCopy["graveyard"], existingCard]
                await alterBoard({ location: [endBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: endBoardCopy["graveyard"] })
            }
            let linkZoneCopy = [...this.state.linkZones]
            card.exists = true
            linkZoneCopy[endCardIndex] = card
            await alterLinkZone({ location: ["linkZones"], updates: linkZoneCopy, hostUsername: this.state.hostedBy })
            this.toggleAppropriateZone(startCardZone)
        }
        // Close the viewer once its last card is gone. The callback runs after React applies
        // the updates above, so it sees the new deck rather than the old one. Most drops above
        // have closed it already, and the close is a toggle, so only close one still open:
        // toggling again reopened an empty popup whose card row covered the screen (a freeze).
        this.setState({ [endBoard]: boardCopy }, () => {
            if (startCardZone === "MainDeckView") {
                if (!this.state.mainDeck.length && this.state.mainDeckPopupVisible) this.toggleMainDeckPopup()
            } else if (startCardZone === "SendToGraveyard") {
                if (!this.state[thisBoard].graveyard.length && this.state.graveyardPopupVisible) this.toggleGraveyardPopup()
            } else if (startCardZone === "SendToBanishedZone") {
                if (!this.state[thisBoard].banishedZone.length && this.state.banishedZonePopupVisible) this.toggleBanishedZonePopup()
            }
        })
    }
    toggleAppropriateZone = (startCardZone) => {
        if (startCardZone === "MainDeckView") {
            this.toggleMainDeckPopup()
        } else if (startCardZone === "SendToGraveyard") {
            this.toggleGraveyardPopup()
        } else if (startCardZone === "SendToBanishedZone") {
            this.toggleBanishedZonePopup()
        } else if (startCardZone === "ExtraDeckView") {
            this.toggleExtraDeckPopup()
        }
    }
    manageCardOnField = async (startLocation, endLocation, card) => {
        if (this.reviewing()) return
        let { thisBoard } = this.state
        let [startCardZone, startCardIndex] = startLocation
        let [endCardZone, endCardIndex] = endLocation

        let boardCopy = { ...this.state[thisBoard] }
        console.log(startCardZone, "=>", endCardZone)
        if (endCardZone === "extraDeck" && !(isExtraDeckCard(card)) || endCardZone === "mainDeck" && (isExtraDeckCard(card))) {
            this.toggleAppropriateZone(startCardZone)
            return console.log("bad request!")
        }
        if ((endCardZone === "mainDeck" || endCardZone === "extraDeck") && startCardZone !== "linkZone") {
            if (card.user !== this.props.user.username) {
                //prevent user from putting opponent's cards in his own deck
                return
            }
            if (card.desc === "This card can be used as any Token.") {
                return
            }
            if ("counters" in card) {
                card.counters = 0
            }
            card.exists = false
            card.set = false
            card.defensePosition = false
            // An Xyz Monster going back to a deck leaves its Xyz Materials in the graveyard.
            if ((card.xyzMaterials || []).length) {
                await alterBoard({ location: [thisBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: [...boardCopy.graveyard, ...card.xyzMaterials] })
            }
            delete card.xyzMaterials
            await this.putInDeck(endCardZone, card)
            boardCopy[startCardZone][startCardIndex] = { card: { defenseMode: false, exists: false } }
            return await alterBoard({ location: [thisBoard, startCardZone], hostUsername: this.state.hostedBy, zone: boardCopy[startCardZone] })
        } else if ((endCardZone === "mainDeck" || endCardZone === "extraDeck") && startCardZone === "linkZone") {
            if (card.user !== this.props.user.username) {
                //prevent user from putting opponent's cards in his own deck
                return
            }
            if (card.desc === "This card can be used as any Token.") {
                return
            }


            let linkZones = [...this.state.linkZones]
            card.exists = false
            card.set = false
            card.defensePosition = false
            await this.putInDeck(endCardZone, card)

            linkZones[startCardIndex] = { card: { defenseMode: false, exists: false } }
            card.exists = true
            return await alterLinkZone({ location: ["linkZones"], updates: linkZones, hostUsername: this.state.hostedBy })
        } else if ((endCardZone === "graveyard" || endCardZone === "banishedZone" || endCardZone === "cancel") && startCardZone !== "linkZone") {
            if (card.user !== this.props.user.username) {
                //prevent user from putting opponent's cards in his own deck
                return
            }
            card.exists = false
            card.set = false
            card.defensePosition = false
            //start here
            if ("counters" in card) {
                card.counters = 0
            }
            if (endCardZone === "cancel") endCardZone = "hand"
            if (endCardZone === "hand" && isExtraDeckCard(card)) {
                // An Extra Deck monster returns to the Extra Deck, and leaves its zone. Its Xyz
                // Materials go to the graveyard: the Extra Deck is kept on this phone, so the
                // server's rule for them can't see this move.
                boardCopy[startCardZone][startCardIndex] = { card: { defenseMode: false, exists: false } }
                if ((card.xyzMaterials || []).length) {
                    boardCopy.graveyard = [...boardCopy.graveyard, ...card.xyzMaterials]
                    await alterBoard({ location: [thisBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: boardCopy.graveyard })
                }
                delete card.xyzMaterials
                await this.putInDeck("extraDeck", card)
            } else {
                if (card.desc !== "This card can be used as any Token.") {
                    boardCopy[startCardZone][startCardIndex] = { card: { defenseMode: false, exists: false } }
                    boardCopy[endCardZone].push(card)
                }
            }
        } else if ((endCardZone === "graveyard" || endCardZone === "banishedZone" || endCardZone === "cancel") && startCardZone === "linkZone") {
            if (card.user !== this.props.user.username) {
                //prevent user from putting opponent's cards in his own deck
                return
            }
            card.exists = false
            card.set = false
            card.defensePosition = false
            if ("counters" in card) {
                card.counters = 0
            }
            let linkZones = [...this.state.linkZones]
            if (endCardZone === "cancel") endCardZone = "hand"
            if (endCardZone === "hand" && isExtraDeckCard(card)) {
                await this.putInDeck("extraDeck", card)
            } else {
                linkZones[startCardIndex] = { card: { defenseMode: false, exists: false } }
                boardCopy[endCardZone].push(card)
            }
            // beans
            await alterBoard({ location: [thisBoard, endCardZone], hostUsername: this.state.hostedBy, zone: boardCopy[endCardZone] })
            return await alterLinkZone({ location: ["linkZones"], updates: linkZones, hostUsername: this.state.hostedBy })

        } else {
            if ((startCardZone == endCardZone && startCardIndex == endCardIndex)) {
                return console.log("bad request!")
            }
            // An Xyz Monster on the field dropped onto another of your monsters starts an Xyz
            // Summon on top of it (as Rank-Up effects do); it keeps its own materials.
            if (isXyzMonster(card) && card.user === this.props.user.username && endCardZone === "m1" && boardCopy.m1[endCardIndex] && boardCopy.m1[endCardIndex].exists && boardCopy.m1[endCardIndex].user === this.props.user.username) {
                return this.beginXyzSummon({ ...card }, endCardIndex, { from: startCardZone, index: startCardIndex })
            }
            if (endCardZone === "st" && startCardZone === "m1") {
                // A monster goes to a Spell & Trap Zone only when an effect puts it there.
                if (/Monster/.test(card.type || "") && (await this.askChoice(`Move ${card.name} to a Spell & Trap Zone?`, "Monsters only go there when a card effect equips them or treats them as a Spell or Trap.", ["Move"])) !== 0) return
                if (card.set) {
                    card.defensePosition = false
                }


            } else if (endCardZone === "m1" && startCardZone === "st") {
                if (card.set) {
                    card.defensePosition = true
                }

            }
            if (endCardZone === "linkZone") {
                let linkZones = [...this.state.linkZones]

                if (linkZones[endCardIndex].exists) {
                    let existingCard = linkZones[endCardIndex]
                    existingCard.exists = false
                    existingCard.set = false
                    existingCard.defensePosition = false
                    boardCopy["graveyard"] = [...boardCopy["graveyard"], existingCard]
                    await alterBoard({ location: [thisBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: boardCopy["graveyard"] })
                }
                if (startCardZone === "linkZone") {
                    linkZones[startCardIndex] = { card: { defenseMode: false, exists: false } }
                    card.exists = true
                    linkZones[endCardIndex] = card
                    return await alterLinkZone({ location: ["linkZones"], updates: linkZones, hostUsername: this.state.hostedBy })

                } else {
                    let linkZoneCopy = [...this.state.linkZones]
                    card.exists = true
                    linkZoneCopy[endCardIndex] = card
                    await alterLinkZone({ location: ["linkZones"], updates: linkZoneCopy, hostUsername: this.state.hostedBy })
                    boardCopy[startCardZone][startCardIndex] = { card: { defenseMode: false, exists: false } }
                    await alterBoard({ location: [thisBoard, startCardZone], hostUsername: this.state.hostedBy, zone: boardCopy[startCardZone] })
                    return
                }



                //finish implementing link zone logic here

            } else {
                if (!(await this.confirmReplace(boardCopy[endCardZone][endCardIndex]))) return
                if (boardCopy[endCardZone][endCardIndex].exists) {
                    let existingCard = boardCopy[endCardZone][endCardIndex]
                    if (existingCard.desc !== "This card can be used as any Token.") {
                        existingCard.exists = false
                        existingCard.set = false
                        existingCard.defensePosition = false
                        boardCopy["graveyard"] = [...boardCopy["graveyard"], existingCard]
                        await alterBoard({ location: [thisBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: boardCopy["graveyard"] })
                    }
                }
                if (startCardZone === "linkZone") {
                    let linkZones = this.state.linkZones
                    linkZones[startCardIndex] = { card: { defenseMode: false, exists: false } }
                    await alterLinkZone({ location: ["linkZones"], updates: linkZones, hostUsername: this.state.hostedBy })
                    boardCopy[endCardZone][endCardIndex] = card
                    await alterBoard({ location: [thisBoard, endCardZone], hostUsername: this.state.hostedBy, zone: boardCopy[endCardZone] })
                    return
                } else {
                    boardCopy[startCardZone][startCardIndex] = { card: { defenseMode: false, exists: false } }
                    boardCopy[endCardZone][endCardIndex] = card
                }
            }
        }
        await alterBoard({ location: [thisBoard, startCardZone], hostUsername: this.state.hostedBy, zone: boardCopy[startCardZone] })
        await alterBoard({ location: [thisBoard, endCardZone], hostUsername: this.state.hostedBy, zone: boardCopy[endCardZone] })
    }
    // A card dropped onto a zone that already holds one replaces it only if the player says so
    // (an accidental drop used to send the card there to the graveyard).
    confirmReplace = async (existing) => {
        if (!existing || !existing.exists) return true
        const token = existing.desc === "This card can be used as any Token."
        const name = existing.set && existing.user !== this.props.user.username ? "the Set card" : existing.name
        return (await this.askChoice(`Replace ${name}?`, `${name} is already in that zone. Replacing it ${token ? "removes the Token" : `sends ${name} to the graveyard`}.`, ["Replace"])) === 0
    }
    manageCardInHand = async (type, location, card) => {
        if (this.reviewing()) return
        if (this.waitingOnSummon()) return
        if (type === "Activate" && isTrapCard(card) && !trapActivatesFromHand(card, this.state[this.state.thisBoard]) && this.trapFromHand()) {
            const { duel } = this.state
            let used = false
            await this.updateDuel({ "duel.locks": (duel.locks || []).filter(l => { if (used || !(l && l.kind === "trapFromHand" && l.turn === duel.turn && l.by === this.props.user.username)) return true; used = true; return false }) }).catch(() => { })
        }
        if (type === "Activate") {
            const locked = lockedOut(this.roomNow(), card)
            if (locked) return Alert.alert(card.name, locked)
            const tooLate = isInferno(card) ? infernoProblem(this.roomNow(), this.state.thisBoard) : null
            if (tooLate) return Alert.alert(card.name, tooLate)
            if (!(await this.confirmActivation(card, "hand"))) return
        }

        let { thisBoard } = this.state
        let [cardZone, cardZoneIndex] = location
        let requestType = type.split(" ").join("")
        if (requestType === "RitualSummon") return this.beginRitualSummon(card, cardZoneIndex)
        let boardCopy = { ...this.state[thisBoard] }
        // The zone is copied before it's changed: the array is shared with the room the trigger check
        // compares the next update with (this.lastRoom), which would then already show the card there.
        if (Array.isArray(boardCopy[cardZone])) boardCopy[cardZone] = [...boardCopy[cardZone]]
        const filteredHand = [...boardCopy.hand]
        if (requestType === "SendToGraveyard" || requestType === "SendToBanishedZone" || requestType === "SendToMainDeck") {
            if (requestType === "SendToMainDeck") {
                await this.putInDeck("mainDeck", card)
                removeFirst(filteredHand, e => sameCopy(e, card));
                boardCopy.hand = filteredHand
                await alterBoard({ location: [thisBoard, "hand"], hostUsername: this.state.hostedBy, zone: filteredHand })
            } else {
                boardCopy[cardZone].push(card)
                removeFirst(filteredHand, e => sameCopy(e, card));
                boardCopy.hand = filteredHand
                // One update, so it's seen leaving the hand ("If this card is discarded").
                this.noteWrite([thisBoard])
                await firestore.collection("rooms").doc(this.state.hostedBy).update({ [`${thisBoard}.${cardZone}`]: boardCopy[cardZone], [`${thisBoard}.hand`]: filteredHand })
            }
        } else if (cardZone === "m1" && requestType === "SpecialSummon" && /Monster/.test(card.type || "") && (await this.chooseSpecialSummon(card, "hand")) !== "place") {
            return
        } else if (cardZone === "m1" && /Monster/.test(card.type || "") && !(await this.confirmSummon(card, requestType === "Set" ? "set" : requestType === "SpecialSummon" ? "special" : "normal", "hand"))) {
            return
        } else if (this.isNormalSummon(card, cardZone, requestType) && !(await this.confirmNormalSummon(card, requestType === "Set"))) {
            return
        } else if (cardZone === "st" && requestType === "Set" && !(await this.confirmSetCard(card))) {
            return
        } else if (cardZone === "m1" && (requestType === "NormalSummon" || requestType === "Set") && tributesNeeded(card) - fewerTributes(this.roomNow(), card, this.state.thisBoard) > 0) {
            this.beginTributeSummon(card, cardZoneIndex, requestType === "Set")
        } else {
            card.exists = true
            //add to field
            //retrieve stuff I'm going to need
            // Light of Intervention: Normal Summoned in face-up Defense Position instead of Set.
            const faceUpDefense = requestType === "Set" && cardZone === "m1" && /Monster/.test(card.type || "") && setsFaceUp(this.roomNow())
            if (faceUpDefense) { requestType = "NormalSummon"; card.defensePosition = true; card.set = false }
            if (requestType === "Set") {
                if (card.type.includes("Monster") && cardZone !== "st") {
                    card.defensePosition = true
                }
                card.set = true
                // Remember when it was set: a Trap normally can't be activated that turn.
                if (this.state.duel) card.setTurn = this.state.duel.turn
            }
            //update locally
            if (boardCopy[cardZone][cardZoneIndex].exists) {

                let existingCard = boardCopy[cardZone][cardZoneIndex]
                if (existingCard.desc !== "This card can be used as any Token.") {
                    existingCard.exists = false
                    existingCard.set = false
                    existingCard.defensePosition = false

                    boardCopy["graveyard"] = [...boardCopy["graveyard"], existingCard]
                    await alterBoard({ location: [thisBoard, "graveyard"], hostUsername: this.state.hostedBy, zone: boardCopy["graveyard"] })
                }

            }
            // Hieratic Dragon of Tefnuit can't attack the turn it's Special Summoned from the hand.
            if (cardZone === "m1" && requestType === "SpecialSummon" && this.state.duel && noAttackWhenSummonedFromHand(card)) card.noAttackTurn = this.state.duel.turn
            // A Special Summon from the hand (the Dragon Rulers go back in the End Phase).
            if (cardZone === "m1" && requestType === "SpecialSummon") card.specialSummoned = true
            boardCopy[cardZone][cardZoneIndex] = card
            removeFirst(filteredHand, e => sameCopy(e, card));
            boardCopy.hand = filteredHand
            // The zone and the hand in one update: in two, the card would be on the field before it
            // left the hand, and "When this card is Normal Summoned" effects (server/shared/triggers.js)
            // would take it for a Special Summon.
            this.noteWrite([thisBoard])
            await firestore.collection("rooms").doc(this.state.hostedBy).update({ [`${thisBoard}.${cardZone}`]: boardCopy[cardZone], [`${thisBoard}.hand`]: filteredHand })
            if (this.isNormalSummon(card, cardZone, requestType)) await this.recordNormalSummon(card, requestType === "Set").catch(() => { })
            // An Equip Spell that summons what it equips (Premature Burial) runs its effect instead.
            if (cardZone === "st" && requestType === "Activate" && isEquipSpell(card) && !this.summonsWhatItEquips(card)) this.beginEquip(cardZoneIndex)
            else if (cardZone === "st" && requestType === "Activate" && isRitualSpell(card)) this.offerRitualFromSpell(card, cardZoneIndex)
            else if (cardZone === "st" && requestType === "Activate") this.useCardEffect(card, ["st", cardZoneIndex])
        }

    }
    // Makyura the Destructor: "You can activate 1 Trap Card from your hand this turn."
    trapFromHand = (card) => {
        const { duel } = this.state
        if (card && activatesFromHand(card, this.state[this.state.thisBoard], duel, this.props.user.username)) return true
        return !!duel && (duel.locks || []).some(l => l && l.kind === "trapFromHand" && l.turn === duel.turn && l.by === this.props.user.username)
    }
    presentHandOptions = async (location, card) => {
        if (this.reviewing()) return
        await this.cardDetailGone()
        let options = {
            m1: ["Cancel", "Special Summon", "Normal Summon", "Set"],
            st: ["Cancel", "Activate", "Set"],
        }
        if (location[0] === "graveyard" || location[0] === "banishedZone" || location[0] === "mainDeck") {
            const type = `Send To ${location[0].charAt(0).toUpperCase() + location[0].slice(1)}`
            this.manageCardInHand(type, location, card)
        } else if (location[0] === "m1" && isRitualMonster(card)) {
            // Ritual Monsters aren't Normal Summoned or Set: they're Ritual Summoned with a Ritual
            // Spell, or Special Summoned by another card's effect.
            const ritualOptions = ["Cancel", "Ritual Summon", "Special Summon"]
            showMenu({ title: card.name, options: ritualOptions, cancelButtonIndex: 0 },
                index => index !== 0 && this.manageCardInHand(ritualOptions[index], location, card))
        } else if (location[0] === "extraDeck") {

        } else if (location[0] === "linkZone") {

        } else if (location[0] === "st" && isTrapCard(card) && !trapActivatesFromHand(card, this.state[this.state.thisBoard]) && !this.trapFromHand(card)) {
            // A Trap is set first and activated later. Among cards released up to July 2014 only
            // Black Sonic and Delta Crow - Anti Reverse say they can be activated from the hand,
            // so those still get the choice.
            this.manageCardInHand("Set", location, card)
        } else {
            showMenu(
                {
                    title: card.name,
                    options: options[location[0]],
                    cancelButtonIndex: 0
                },
                index => index !== 0 && this.manageCardInHand(options[location[0]][index], location, card)
            );
        }
    }
    // ---- Xyz Summons (see utils/xyz.js) ----
    // Light checking: a monster that doesn't fit what the card asks for can still be used, after
    // saying why, since card effects can change Levels or allow other materials.
    confirmXyzMaterial = (card, requirement) => this.prompt(() => new Promise(resolve => {
        const problem = materialProblem(card, requirement) || xyzLevelLock(this.state.duel, this.props.user.username, card)
        if (!problem) return resolve(true)
        Alert.alert("Use as Xyz Material?", `${card.name} ${problem}. Use it anyway?`, [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Use It", onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) })
    }))
    // source says where the Xyz Monster comes from: { from: "extraDeck" }, { from: "graveyard" |
    // "banishedZone", board }, or a field zone { from: "m1" | "st", index }.
    beginXyzSummon = async (card, anchor, source = { from: "extraDeck" }) => {
        const first = this.state[this.state.thisBoard].m1[anchor]
        // Downerd Magician, Constellar Ptolemy M7: Summoned on top of one Xyz Monster you control.
        const { requirement, problem } = xyzRequirementFor(card, first, { phase: this.state.duel && this.state.duel.phase })
        if (problem && (await this.askChoice("Xyz Summon?", `${problem}. Use it as an ordinary Xyz Material instead?`, ["Continue"])) !== 0) return
        if (!(await this.confirmXyzMaterial(first, requirement))) return
        Haptics.impactAsync("medium")
        this.setState({ xyzSummon: { card, anchor, chosen: [anchor], requirement, source } })
    }
    toggleXyzMaterial = async (index) => {
        const { xyzSummon } = this.state
        if (!xyzSummon || index === xyzSummon.anchor) return
        // Advanced Heraldry Art: only the monsters the effect says.
        if (xyzSummon.only && (xyzSummon.fixed || !xyzSummon.only.includes(index))) return
        // The Xyz Monster being moved can't be its own material.
        if (xyzSummon.source && xyzSummon.source.from === "m1" && xyzSummon.source.index === index) return
        if (xyzSummon.chosen.includes(index)) {
            return this.setState({ xyzSummon: { ...xyzSummon, chosen: xyzSummon.chosen.filter(i => i !== index) } })
        }
        const card = this.state[this.state.thisBoard].m1[index]
        if (!card || !card.exists) return
        if (!(await this.confirmXyzMaterial(card, xyzSummon.requirement))) return
        Haptics.selectionAsync()
        // The summon may have been cancelled while the question was open.
        this.setState(s => s.xyzSummon ? { xyzSummon: { ...s.xyzSummon, chosen: [...s.xyzSummon.chosen, index] } } : null)
    }
    cancelXyzSummon = () => this.setState({ xyzSummon: null })
    confirmXyzSummon = () => {
        const { xyzSummon } = this.state
        if (!xyzSummon) return
        const { card, chosen, requirement } = xyzSummon
        const { min, max } = requirement
        const outOfRange = chosen.length < min || (max && chosen.length > max)
        if (!outOfRange) return this.finishXyzSummon()
        Alert.alert("Xyz Summon?", `${card.name} needs ${countText(requirement)} materials, and ${chosen.length} ${chosen.length === 1 ? "is" : "are"} chosen. Summon it anyway?`, [
            { text: "Cancel", style: "cancel" },
            { text: "Summon", onPress: this.finishXyzSummon },
        ])
    }
    finishXyzSummon = async () => {
        if (!this.state.xyzSummon) return
        const position = await this.summonPosition("xyzSummon", this.state.xyzSummon.card)
        if (!position) return
        const { xyzSummon, thisBoard } = this.state
        if (!xyzSummon) return
        const { card, anchor, chosen, requirement, source = { from: "extraDeck" } } = xyzSummon
        const empty = () => ({ card: { defenseMode: false, exists: false } })
        const m1 = [...this.state[thisBoard].m1]
        // A monster moved from the field keeps its own materials, under the new ones.
        const xyzMaterials = source.from === "m1" || source.from === "st" ? [...(card.xyzMaterials || [])] : []
        for (const index of chosen) {
            if (m1[index] && m1[index].exists) xyzMaterials.push(...asMaterials(m1[index]))
            if (index !== anchor) m1[index] = empty()
        }
        if (source.from === "m1") m1[source.index] = empty()
        // On top of another Xyz Monster: Constellar Ptolemy M7's "the following effect cannot be
        // activated this turn" reads overlaySummonedTurn.
        const overlay = requirement && requirement.overlay && this.state.duel ? { overlaySummonedTurn: this.state.duel.turn } : {}
        m1[anchor] = { ...card, exists: true, set: false, defensePosition: position === "defense", user: this.props.user.username, xyzMaterials, ...overlay }
        this.setState({ xyzSummon: null })
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        if (source.from === "extraDeck") {
            await this.deckOp("take", { pile: "extraDeck", id: card.id, uid: card.uid }).catch(error => console.log("extra deck take failed", error))
        } else if (source.from === "graveyard" || source.from === "banishedZone") {
            const pile = [...this.state[source.board][source.from]]
            removeFirst(pile, e => sameCopy(e, card))
            await alterBoard({ location: [source.board, source.from], zone: pile, hostUsername: this.state.hostedBy })
        } else if (source.from === "st") {
            const st = [...this.state[thisBoard].st]
            st[source.index] = empty()
            await alterBoard({ location: [thisBoard, "st"], zone: st, hostUsername: this.state.hostedBy })
        }
        await alterBoard({ location: [thisBoard, "m1"], zone: m1, hostUsername: this.state.hostedBy })
    }
    detachXyzMaterial = (zoneLocation, xyzCard) => {
        const [cardZone, cardZoneIndex] = zoneLocation
        const materials = xyzCard.xyzMaterials || []
        const detach = async (i) => {
            const { thisBoard } = this.state
            const board = this.state[thisBoard]
            const zone = [...board[cardZone]]
            const current = zone[cardZoneIndex]
            if (!current || !current.xyzMaterials || !current.xyzMaterials[i]) return
            const remaining = current.xyzMaterials.filter((_, k) => k !== i)
            zone[cardZoneIndex] = { ...current, xyzMaterials: remaining }
            await alterBoard({ location: [thisBoard, "graveyard"], zone: [...board.graveyard, current.xyzMaterials[i]], hostUsername: this.state.hostedBy })
            await alterBoard({ location: [thisBoard, cardZone], zone, hostUsername: this.state.hostedBy })
        }
        if (materials.length === 1) return detach(0)
        const options = ["Cancel", ...materials.map(m => m.name)]
        showMenu({ title: "Detach which material?", options, cancelButtonIndex: 0 }, index => index !== 0 && detach(index - 1))
    }
    // More Xyz Materials for a monster already on the field (server/shared/attach-material.js): your other monsters, your
    // hand or your graveyard.
    attachXyzMaterial = async (zoneLocation, xyzCard) => {
        const index = zoneLocation[1], me = this.props.user.username
        const options = attachOptions(this.state[this.state.thisBoard], index, xyzCard)
        if (!options.length) return
        const keys = await this.pickCards({ title: xyzCard.name, question: "Attach which cards as Xyz Materials?", options, n: options.length, upTo: true })
        if (!keys || !keys.length) return
        // The boards as they are now: your opponent may have played while you chose.
        const mine = this.state[this.state.thisBoard], theirs = this.state[this.state.thatBoard]
        const done = attachMaterials(mine, index, xyzCard, options.filter(o => keys.includes(o.key)).map(o => o.card), { me, opponent: me === this.state.host ? this.state.opponent : this.state.host })
        if (!done) return Alert.alert(xyzCard.name, "The field changed while you were choosing. Try again.")
        try {
            await this.writeBoards(done.mine, theirs, { mine, theirs }, { "duel.event": { by: me, kind: "attached", name: xyzCard.name, materials: done.names } })
        } catch (error) {
            Alert.alert("Couldn't attach the materials", error.message)
        }
    }
    // A Gemini Summon is the turn's Normal Summon: the monster gets its effects until it leaves the field.
    geminiSummon = async (card, zoneLocation) => {
        const [zone, index] = zoneLocation
        if (zone !== "m1") return
        if (!(await this.confirmNormalSummon(card))) return
        const board = this.state.thisBoard
        const m1 = [...this.state[board].m1]
        const slot = m1[index]
        const here = slot && slot.card ? slot.card : slot
        if (!here || !here.exists || !sameCopy(here, card)) return
        const updated = { ...here, geminiActive: true }
        m1[index] = slot && slot.card ? { ...slot, card: updated } : updated
        await this.updateDuel({ [`${board}.m1`]: m1, ...this.normalSummonField(card, false) })
    }
    // ---- One Normal Summon or Set per turn ----
    // duel.normalSummon records the turn's Normal Summon or Set (a Set's name stays hidden).
    // Light checking: a second one asks first, since cards like Double Summon allow it.
    isNormalSummon = (card, zone, requestType) => zone === "m1" && (requestType === "NormalSummon" || requestType === "Set") && /Monster/.test((card && card.type) || "")
    confirmNormalSummon = (card = null, set = false) => this.prompt(() => new Promise(resolve => {
        const { duel } = this.state
        const me = this.props.user.username
        const done = duel && duel.normalSummon
        if (!duel || !done || done.by !== me || done.turn !== duel.turn) return resolve(true)
        // Double Summon, or Swap Frog's for a "Frog" monster: a second one this turn.
        if (extraNormalSummon(duel, me, card) && (done.count || 1) < 1 + extraTimes(duel, me)) return resolve(true)
        // Constellar Leonis and the like: one more for that kind of monster while it's face-up.
        if (lastingExtraNormal(this.roomNow(), this.state.thisBoard, card, set) && (done.count || 1) < 2) return resolve(true)
        const what = done.name ? `Normal Summoned ${done.name}` : "Normal Set a monster"
        Alert.alert("Normal Summon again?", `You already ${what} this turn, and you normally get one Normal Summon or Set per turn. Do it anyway?`, [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Do It Anyway", onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) })
    }))
    normalSummonField = (card, set) => {
        const { duel } = this.state
        if (!duel) return {}
        const me = this.props.user.username
        const was = duel.normalSummon && duel.normalSummon.turn === duel.turn && duel.normalSummon.by === me ? (duel.normalSummon.count || 1) : 0
        return { "duel.normalSummon": { turn: duel.turn, by: me, name: set ? null : card.name, count: was + 1 } }
    }
    recordNormalSummon = (card, set) => {
        const fields = this.normalSummonField(card, set)
        return Object.keys(fields).length ? this.updateDuel(fields) : Promise.resolve()
    }
    // ---- Tribute Summons (see utils/tribute.js) ----
    // Dropping a Level 5+ monster from the hand with Normal Summon or Set asks which monsters to
    // Tribute. A monster in the zone it was dropped on is chosen to start with.
    // free: by a card's effect (Escalation of the Monarchs), so not your Normal Summon for the turn.
    beginTributeSummon = (card, index, set, free = false) => {
        const m1 = this.state[this.state.thisBoard].m1
        const own = (i) => m1[i] && m1[i].exists && m1[i].user === this.props.user.username && !tributeBlock(m1[i], "summon", { ...card, setting: set, turn: this.state.duel && this.state.duel.turn })
        Haptics.impactAsync("medium")
        this.setState({ tributeSummon: { card, index, set, free, needed: Math.max(0, tributesNeeded(card) - fewerTributes(this.roomNow(), card, this.state.thisBoard)), chosen: own(index) ? [index] : [], theirs: this.soulExchangeTarget(), castle: set ? null : this.gearCastle(card) } })
    }
    // Ancient Gear Castle: "If you Tribute Summon an "Ancient Gear" monster face-up, you can Tribute this card
    // instead", with a counter for each Tribute it needs: its Spell & Trap Zone, or null.
    gearCastle = (card) => {
        const needed = Math.max(0, tributesNeeded(card) - fewerTributes(this.roomNow(), card, this.state.thisBoard))
        if (!needed || !/Ancient Gear/.test(card.name || "")) return null
        const i = (this.state[this.state.thisBoard].st || []).findIndex(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && c.name === "Ancient Gear Castle" && (Number(c.counters) || 0) >= needed })
        return i >= 0 ? i : null
    }
    // Soul Exchange: the monster of your opponent's you must Tribute this turn, as if you controlled
    // it (card.soulExchange: { user, turn }): its Monster Zone, or null.
    soulExchangeTarget = () => {
        const { duel, thatBoard } = this.state
        const i = ((this.state[thatBoard] || {}).m1 || []).findIndex(c => c && c.exists && c.soulExchange && duel && c.soulExchange === `${this.props.user.username}:${duel.turn}`)
        return i >= 0 ? i : null
    }
    toggleTribute = (index) => {
        const { tributeSummon, thisBoard } = this.state
        if (!tributeSummon) return
        if (tributeSummon.chosen.includes(index)) {
            return this.setState({ tributeSummon: { ...tributeSummon, chosen: tributeSummon.chosen.filter(i => i !== index) } })
        }
        const card = this.state[thisBoard].m1[index]
        if (!card || !card.exists) return
        const blocked = tributeBlock(card, "summon", { ...tributeSummon.card, setting: tributeSummon.set, turn: this.state.duel && this.state.duel.turn })
        if (blocked) return Alert.alert("Can't Tribute it", blocked)
        Haptics.selectionAsync()
        this.setState({ tributeSummon: { ...tributeSummon, chosen: [...tributeSummon.chosen, index] } })
    }
    cancelTributeSummon = () => this.setState({ tributeSummon: null })
    confirmTributeSummon = () => {
        const { tributeSummon } = this.state
        if (!tributeSummon) return
        const { card, chosen, needed, set } = tributeSummon
        const what = set ? "Set" : "Summon"
        // Double Coston counts as 2 Tributes for a DARK monster.
        const row = (this.state[this.state.thisBoard] || {}).m1 || []
        const borrowed = tributeSummon.theirs != null ? this.state[this.state.thatBoard].m1[tributeSummon.theirs] : null
        const count = chosen.length + (borrowed ? 1 : 0)
        const worth = (borrowed ? tributeWorth(borrowed, card) : 0) + chosen.reduce((n, i) => { const slot = row[i]; return n + tributeWorth(slot && slot.card ? slot.card : slot, card, this.state[this.state.thisBoard]) }, 0)
        if (worth === needed || count === needed || (count === 3 && MAY_USE_THREE.test(card.desc || "")) || (count >= needed && !borrowed && ANY_WATER.test(card.desc || "") && chosen.every(i => { const c = row[i] && row[i].card ? row[i].card : row[i]; return c && c.attribute === "WATER" })) || (count === 0 && (canSkipTributes(card, this.state[this.state.thisBoard], this.state[this.state.thatBoard], (this.state.duel || {}).turn) || this.freeVampire(card)))) return this.finishTributeSummon()
        // Mausoleum of the Emperor (either player's): 1000 LP for each Tribute it would need, at most 2000.
        const tomb = [this.state[this.state.thisBoard], this.state[this.state.thatBoard]].some(b => ((b || {}).st || []).some(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && c.name === "Mausoleum of the Emperor" }))
        const price = Math.min(2000, 1000 * needed)
        if (count === 0 && tomb && needed > 0 && (Number(this.state[this.state.thisBoard].lifePoints) || 0) > price) {
            return Alert.alert("Mausoleum of the Emperor", `Pay ${price} LP to ${what === "Set" ? "Set" : "Normal Summon"} ${card.name} without Tributing?`, [
                { text: "Cancel", style: "cancel" },
                { text: `Pay ${price} LP`, onPress: () => this.finishTributeSummon({ pay: price }) },
            ])
        }
        // Elemental HERO Necroshade in your graveyard: once, a Level 5+ "Elemental HERO" with no Tributes.
        if (chosen.length === 0 && necroshadeIndex(card, (this.state[this.state.thisBoard] || {}).graveyard, set) >= 0) {
            return Alert.alert("Elemental HERO Necroshade", `Use Elemental HERO Necroshade in your graveyard to Normal Summon ${card.name} without Tributing? It can do this once while it's in your graveyard.`, [
                { text: "Cancel", style: "cancel" },
                { text: "Use Necroshade", onPress: () => this.finishTributeSummon({ necroshade: true }) },
            ])
        }
        Alert.alert(`Tribute ${what}?`, `${card.name} normally needs ${needed} Tribute${needed === 1 ? "" : "s"}, and ${chosen.length} ${chosen.length === 1 ? "is" : "are"} chosen. ${what} it anyway?`, [
            { text: "Cancel", style: "cancel" },
            { text: `${what} Anyway`, onPress: () => this.finishTributeSummon() },
        ])
    }
    finishTributeSummon = async (how = {}) => {
        const { tributeSummon, thisBoard, duel } = this.state
        if (!tributeSummon) return
        const { card, index } = tributeSummon
        // Ancient Gear Castle is Tributed instead of any monster.
        const slot = how && how.castle != null ? (this.state[thisBoard].st || [])[how.castle] : null
        const castle = slot && slot.card ? slot.card : slot
        const chosen = castle ? [] : tributeSummon.chosen, theirs = castle ? null : tributeSummon.theirs
        // Light of Intervention: a monster that would be Set is Normal Summoned in face-up Defense Position.
        const faceUpDefense = tributeSummon.set && setsFaceUp(this.roomNow())
        const set = tributeSummon.set && !faceUpDefense
        const board = this.state[thisBoard]
        const m1 = [...board.m1]
        const empty = () => ({ card: { defenseMode: false, exists: false } })
        const tributed = chosen.filter(i => m1[i] && m1[i].exists).map(i => m1[i])
        // The new monster goes where it was dropped, or into a tributed or empty zone.
        const free = (i) => !(m1[i] && m1[i].exists) || chosen.includes(i)
        const zones = [index, ...chosen, 1, 2, 3, 4, 5]
        const target = zones.find(free)
        if (target == null) return Alert.alert("No free Monster Zone", "Choose a monster to Tribute, or free up a Monster Zone first.")
        this.setState({ tributeSummon: null })
        const graveyard = [...board.graveyard]
        const shade = how && how.necroshade === true ? necroshadeIndex(card, graveyard, set) : -1
        if (shade >= 0) graveyard[shade] = { ...graveyard[shade], necroshadeUsed: true }
        for (const i of chosen) {
            if (m1[i] && m1[i].exists) graveyard.push(...asTributed(m1[i]))
            m1[i] = empty()
        }
        // What it was Tribute Summoned with, for effects that ask (server/shared/moments.js).
        const offered = [...tributed, ...(castle ? [castle] : []), ...(theirs != null && this.state[this.state.thatBoard].m1[theirs] ? [this.state[this.state.thatBoard].m1[theirs]] : [])]
        m1[target] = { ...card, exists: true, set, defensePosition: set || faceUpDefense, ...(offered.length ? { tributes: offered.map(c => ({ name: c.name, race: c.race, attribute: c.attribute, type: c.type, atk: Number(c.atk) || 0, def: Number(c.def) || 0, level: Number(c.levelNow ?? c.level) || 0, ...(c.uid ? { uid: c.uid } : {}) })) } : {}), user: this.props.user.username, ...(set && duel ? { setTurn: duel.turn } : {}) }
        // Summoned without its Tributes: some cards' original ATK changes (Hieratic Dragon of Eset).
        const taken = theirs != null ? this.state[this.state.thatBoard].m1[theirs] : null
        const lowered = !tributed.length && !taken && !castle && tributesNeeded(card) > 0 && shade < 0 && !(how && how.pay) ? noTributeAtk(card) : null
        if (lowered != null) m1[target].originalAtk = lowered
        if (lowered != null && noTributeDef(card) != null) m1[target].originalDef = noTributeDef(card)
        if (lowered != null && noTributeLevel(card) != null) m1[target].levelNow = noTributeLevel(card)
        // Archfiend Emperor: "If Summoned this way, this card is destroyed during the End Phase."
        if (lowered != null && this.state.duel && /If Summoned this way, this card is destroyed during the End Phase/i.test(card.desc || "")) m1[target].endPhaseGo = { kind: "destroy", turn: this.state.duel.turn }
        const hand = [...board.hand]
        removeFirst(hand, e => sameCopy(e, card))
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        const fields = { [`${thisBoard}.m1`]: m1, [`${thisBoard}.graveyard`]: graveyard, [`${thisBoard}.hand`]: hand, ...(tributeSummon.free ? {} : this.normalSummonField(card, set)) }
        if (taken && taken.exists) {
            const other = this.state.thatBoard
            fields[`${other}.m1`] = this.state[other].m1.map((c, i) => (i === theirs ? empty() : c))
            fields[`${other}.graveyard`] = [...(this.state[other].graveyard || []), ...(taken.isToken ? [] : asTributed(taken))]
        }
        if (castle) {
            fields[`${thisBoard}.st`] = board.st.map((c, i) => (i === how.castle ? { card: { exists: false } } : c))
            fields[`${thisBoard}.graveyard`] = [...graveyard, ...asTributed(castle).map(c => ({ ...c, counters: 0 }))]
        }
        if (how && how.pay) fields[`${thisBoard}.lifePoints`] = Math.max(0, (Number(board.lifePoints) || 0) - how.pay)
        const used = [...tributed, ...(castle ? [castle] : []), ...(taken && taken.exists ? [taken] : [])]
        if (used.length) fields["duel.event"] = { by: this.props.user.username, kind: "tribute", tributes: used.map(c => c.name), set }
        try {
            await this.updateDuel(fields)
        } catch (error) {
            return Alert.alert("Couldn't summon the monster", error.message)
        }
        if (tributed.length) await this.offerTributeTriggers(tributed)
    }
    // ---- the hand size limit ----
    // Ending your turn with more than HAND_LIMIT cards asks which to discard. Resolves to the
    // fields to write with the turn change ({} when nothing is discarded), or null to stay in
    // the End Phase. Effects that lift the limit are why ending the turn without discarding is
    // still offered.
    // Vampire Sorcerer: "1 DARK "Vampire" monster you Normal Summon this turn can be Summoned without Tributing".
    freeVampire = (card) => { const d = this.state.duel; return !!(d && card && card.attribute === "DARK" && /Vampire/.test(card.name || "") && (d.locks || []).some(l => l && l.kind === "freeVampire" && l.turn === d.turn && l.by === this.props.user.username)) }
    handLimitDiscard = () => {
        const { thisBoard } = this.state
        const hand = this.state[thisBoard].hand || []
        // Infinite Cards: "There is no limit to the number of cards in players' hands."
        const noLimit = ["hostBoard", "guestBoard"].some(b => ((this.state[b] || {}).st || []).some(slot => { const c = slot && slot.card ? slot.card : slot; return c && c.exists && !c.set && !c.negated && /^There is no limit to the number of cards in players' hands\.?$/i.test(String(c.desc || "").trim()) }))
        // Silent Wobby, Enervating Mist (simple-rules.js handLimit).
        const excess = noLimit ? 0 : hand.length - handLimit(this.state[thisBoard], this.state[thisBoard === "hostBoard" ? "guestBoard" : "hostBoard"], HAND_LIMIT, this.state.duel, this.props.user.username)
        if (excess <= 0) return Promise.resolve({})
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        return new Promise(resolve => this.setState({ handDiscard: { excess, chosen: [], resolve } }))
    }
    // Dark World Grimoire: what you discard for the limit can come back, before your turn passes.
    controlsGrimoire = () => (this.state[this.state.thisBoard].st || []).some(z => { const c = z && z.card ? z.card : z; return c && c.exists && !c.set && !c.negated && c.name === "Dark World Grimoire" })
    finishHandDiscard = (result) => {
        const { handDiscard, thisBoard } = this.state
        if (!handDiscard) return
        this.setState({ handDiscard: null })
        if (result !== "discard") return handDiscard.resolve(result === "skip" ? {} : null)
        const board = this.state[thisBoard]
        const picked = handDiscard.chosen.map(k => Number(k.split(":")[1])).filter(i => board.hand[i])
        const discarded = picked.map(i => board.hand[i])
        const hand = board.hand.filter((_, i) => !picked.includes(i))
        const grimoire = this.controlsGrimoire()
        handDiscard.resolve({
            [`${thisBoard}.hand`]: hand,
            [`${thisBoard}.graveyard`]: [...board.graveyard, ...discarded.map(c => ({ ...c, exists: false, set: false, defensePosition: false, ...(/Monster/.test(c.type || "") && grimoire ? { limitTurn: this.state.duel && this.state.duel.turn } : {}) }))],
            "duel.event": { by: this.props.user.username, kind: "discarded", names: discarded.map(c => c.name) },
        })
    }
    renderHandDiscard = () => {
        const { handDiscard, thisBoard } = this.state
        const hand = this.state[thisBoard].hand || []
        const { excess, chosen } = handDiscard
        const toggle = (key) => this.setState(s => {
            const d = s.handDiscard
            if (!d) return null
            if (d.chosen.includes(key)) return { handDiscard: { ...d, chosen: d.chosen.filter(k => k !== key) } }
            if (d.chosen.length >= d.excess) return null
            return { handDiscard: { ...d, chosen: [...d.chosen, key] } }
        })
        const confirm = () => {
            if (chosen.length === excess) return this.finishHandDiscard("discard")
            Alert.alert("Choose the cards to discard", `Choose ${excess} card${excess === 1 ? "" : "s"}: ${chosen.length} ${chosen.length === 1 ? "is" : "are"} chosen.`)
        }
        return (
            <PickCardsDialog
                title="Hand size limit"
                subtitle={`You have ${hand.length} cards. Discard ${excess} to end your turn with ${hand.length - excess}.`}
                sections={[{ title: "Your hand", items: hand.map((card, i) => ({ key: `hand:${i}`, card })) }]}
                chosen={chosen}
                onToggle={toggle}
                status={`${chosen.length} of ${excess} chosen`}
                ready={chosen.length === excess}
                confirmTitle={`Discard ${excess}`}
                onConfirm={confirm}
                onCancel={() => this.finishHandDiscard(null)}
                otherAction={{ title: "End turn without discarding (a card lets me)", onPress: () => this.finishHandDiscard("skip") }}
            />
        )
    }
    // ---- Ritual Summons (see utils/ritual.js) ----
    // A Ritual Spell activated with a Ritual Monster it can summon in the hand offers to summon it.
    offerRitualFromSpell = (spell, stIndex) => {
        const hand = this.state[this.state.thisBoard].hand || []
        const monsters = hand.filter(c => isRitualMonster(c) && spellFits(spell, c))
        if (!monsters.length) return this.useCardEffect(spell, ["st", stIndex])
        const start = (monster) => this.beginRitualSummon(monster, null, { from: "st", index: stIndex, card: spell })
        if (monsters.length === 1) {
            return Alert.alert(spell.name, `Ritual Summon ${monsters[0].name}?`, [
                { text: "Not now", style: "cancel" },
                { text: "Ritual Summon", onPress: () => start(monsters[0]) },
            ])
        }
        const options = ["Cancel", ...monsters.map(m => m.name)]
        showMenu({ title: "Ritual Summon which monster?", options, cancelButtonIndex: 0 }, i => i !== 0 && start(monsters[i - 1]))
    }
    // index is the Monster Zone it was dropped on (null to pick one when it's summoned); spell is
    // the Ritual Spell used, when it's already known.
    beginRitualSummon = async (monster, index, spell = null) => {
        const { thisBoard } = this.state
        const board = this.state[thisBoard]
        const found = spell || findRitualSpell(monster, board.hand || [], board.st || [])
        if (!found) {
            const go = await new Promise(resolve => Alert.alert("No Ritual Spell", `${monster.name} is Ritual Summoned with a Ritual Spell, and there's none in your hand or face-up on your field that can summon it. Ritual Summon it anyway?`, [
                { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
                { text: "Summon Anyway", onPress: () => resolve(true) },
            ], { cancelable: true, onDismiss: () => resolve(false) }))
            if (!go) return
        }
        // Forbidden Arts of the Gishki: not after this turn's Battle Phase.
        if (found && found.from === "hand" && !(await this.confirmActivation(found.card, "hand"))) return
        Haptics.impactAsync("medium")
        this.setState({ ritualSummon: { monster, index, spell: found, requirement: ritualRequirement(found && found.card, monster), chosen: [] } })
    }
    // The cards a Ritual Summon can Tribute: your monsters on the field, and the monsters in your
    // hand other than the Ritual Monster itself.
    ritualCandidates = () => {
        const { ritualSummon, thisBoard } = this.state
        const board = this.state[thisBoard]
        const hand = board.hand || []
        const own = hand.findIndex(c => sameCopy(c, ritualSummon.monster))
        const spellInHand = ritualSummon.spell && ritualSummon.spell.from === "hand" ? ritualSummon.spell.index : -1
        // Forbidden Arts of the Gishki: face-up monsters on both sides of the field, and nothing else.
        if (ritualSummon.spell && ritualFromField(ritualSummon.spell.card)) {
            const up = (b, key) => ((b && b.m1) || []).map((card, i) => ({ key: `${key}:${i}`, card })).filter(({ card }) => card && card.exists && !card.set && !tributeBlock(card, "ritual"))
            return { fromHand: [], fromField: up(board, "m1"), fromTheirs: up(this.state[this.state.thatBoard], "theirs"), fromDeck: [], fromGrave: [], own }
        }
        const fromHand = hand.map((card, i) => ({ key: `hand:${i}`, card })).filter(({ card }, i) => i !== own && i !== spellInHand && /Monster/.test(card.type || ""))
        const fromField = (board.m1 || []).map((card, i) => ({ key: `m1:${i}`, card })).filter(({ card }) => card && card.exists && card.user === this.props.user.username)
        // Advanced Ritual Art: Normal Monsters from the Deck, and nothing else.
        if (ritualSummon.spell && ritualFromDeck(ritualSummon.spell.card)) {
            const fromDeck = (this.state.mainDeck || []).map((card, i) => ({ key: `deck:${card.id}:${i}`, card })).filter(({ card }) => card.type === "Normal Monster")
            return { fromHand: [], fromField: [], fromDeck, fromGrave: [], own }
        }
        // The Djinns of Rituals: banished from the graveyard as one of the monsters.
        const fromGrave = djinnsIn(board.graveyard).map(({ card, index }) => ({ key: `gy:${index}`, card }))
        return { fromHand, fromField, fromDeck: [], fromGrave, own }
    }
    ritualTributes = () => {
        const { fromHand, fromField, fromTheirs = [], fromDeck, fromGrave } = this.ritualCandidates()
        const chosen = this.state.ritualSummon.chosen
        return [...fromHand, ...fromField, ...fromTheirs, ...fromDeck, ...fromGrave].filter(item => chosen.includes(item.key))
    }
    confirmRitualSummon = () => {
        const { ritualSummon } = this.state
        if (!ritualSummon) return
        const problems = ritualProblems(this.ritualTributes().map(t => t.card), ritualSummon.requirement)
        if (!problems.length) return this.finishRitualSummon()
        Alert.alert("Ritual Summon anyway?", problems.join(" "), [
            { text: "Cancel", style: "cancel" },
            { text: "Summon Anyway", onPress: this.finishRitualSummon },
        ])
    }
    finishRitualSummon = async () => {
        if (!this.state.ritualSummon) return
        const position = await this.summonPosition("ritualSummon", this.state.ritualSummon.monster)
        if (!position) return
        const { ritualSummon, thisBoard } = this.state
        if (!ritualSummon) return
        const { monster, index, spell } = ritualSummon
        const board = this.state[thisBoard]
        // Gishki Photomirror.
        const pay = ritualPay(spell && spell.card, monster), lpNow = Number(board.lifePoints) || 0
        if (pay && lpNow <= pay) return Alert.alert(spell.card.name, `You need more than ${pay} LP to Summon ${monster.name} with it.`)
        const { own } = this.ritualCandidates()
        const tributes = this.ritualTributes()
        const handTaken = new Set([own, ...tributes.filter(t => t.key.startsWith("hand:")).map(t => Number(t.key.split(":")[1]))])
        if (spell && spell.from === "hand") handTaken.add(spell.index)
        const fieldTaken = tributes.filter(t => t.key.startsWith("m1:")).map(t => Number(t.key.split(":")[1]))
        const empty = () => ({ card: { defenseMode: false, exists: false } })
        const m1 = [...board.m1]
        const free = (i) => i != null && (!(m1[i] && m1[i].exists) || fieldTaken.includes(i))
        const target = [index, ...fieldTaken, 1, 2, 3, 4, 5].find(free)
        if (target == null) return Alert.alert("No free Monster Zone", "Tribute a monster on the field, or free up a Monster Zone first.")
        this.setState({ ritualSummon: null })
        const fromGrave = tributes.filter(t => t.key.startsWith("gy:"))
        const graveTaken = new Set(fromGrave.map(t => Number(t.key.split(":")[1])))
        const graveyard = board.graveyard.filter((_, i) => !graveTaken.has(i))
        const used = tributes.filter(t => !t.key.startsWith("deck:") && !t.key.startsWith("gy:") && !t.key.startsWith("theirs:"))
        // Your opponent's monsters (Forbidden Arts of the Gishki) go to their owner's graveyard.
        const fromTheirs = tributes.filter(t => t.key.startsWith("theirs:"))
        const { thatBoard } = this.state
        const theirM1 = [...this.state[thatBoard].m1], theirGrave = [...(this.state[thatBoard].graveyard || [])]
        for (const t of fromTheirs) {
            theirM1[Number(t.key.split(":")[1])] = empty()
            for (const c of asTributed(t.card)) (c.user === this.props.user.username ? graveyard : theirGrave).push(c)
        }
        // Advanced Ritual Art: the Normal Monsters leave the Deck for the graveyard (sent, not Tributed).
        const fromDeck = tributes.filter(t => t.key.startsWith("deck:"))
        for (const t of fromDeck) {
            const taken = await this.deckOp("take", { pile: "mainDeck", id: t.card.id, uid: t.card.uid }).catch(() => null)
            if (taken && taken.card) graveyard.push({ ...taken.card, exists: false, set: false, defensePosition: false })
        }
        if (fromDeck.length) await this.deckOp("shuffle").catch(() => {})
        for (const t of used) graveyard.push(...asTributed(t.card))
        for (const i of fieldTaken) m1[i] = empty()
        const st = [...board.st]
        if (spell) {
            graveyard.push({ ...spell.card, exists: false, set: false, defensePosition: false })
            if (spell.from === "st") st[spell.index] = empty()
        }
        // Dawn of the Herald: the Spell that made it and its Tributes (shared/triggers.js).
        m1[target] = { ...monster, exists: true, set: false, defensePosition: position === "defense", user: this.props.user.username, specialSummoned: true, ...(spell ? { ritualBy: copyKey(spell.card), ritualTributes: used.map(t => copyKey(t.card)) } : {}), ...ritualWith(tributes.map(t => t.card)) }
        if (spell && ritualHalves(spell.card)) m1.splice(0, m1.length, ...halveRitual(m1, target))
        const hand = (board.hand || []).filter((_, i) => !handTaken.has(i))
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        const fields = { ...(fromTheirs.length ? { [`${thatBoard}.m1`]: theirM1, [`${thatBoard}.graveyard`]: theirGrave } : {}), [`${thisBoard}.m1`]: m1, [`${thisBoard}.st`]: st, [`${thisBoard}.hand`]: hand, [`${thisBoard}.graveyard`]: graveyard }
        if (pay) fields[`${thisBoard}.lifePoints`] = lpNow - pay
        if (fromGrave.length) fields[`${thisBoard}.banishedZone`] = [...(board.banishedZone || []), ...fromGrave.map(t => ({ ...t.card, exists: false }))]
        fields["duel.event"] = { by: this.props.user.username, kind: "ritual", name: monster.name, spell: spell ? spell.card.name : null, tributes: tributes.map(t => t.card.name), ...(fromDeck.length ? { fromDeck: true } : {}) }
        try {
            await this.updateDuel(fields)
        } catch (error) {
            return Alert.alert("Couldn't Ritual Summon the monster", error.message)
        }
        await this.offerTributeTriggers(used.map(t => t.card))
    }
    renderRitualSummon = () => {
        const { ritualSummon } = this.state
        const { monster, spell, requirement, chosen } = ritualSummon
        const { fromHand, fromField, fromTheirs = [], fromDeck, fromGrave } = this.ritualCandidates()
        const total = levelSum(this.ritualTributes().map(t => t.card))
        const ready = !ritualProblems(this.ritualTributes().map(t => t.card), requirement).length
        const level = (c) => (Number(c.level) ? `Level ${c.level}` : "")
        const toggle = (key) => this.setState(s => s.ritualSummon ? { ritualSummon: { ...s.ritualSummon, chosen: s.ritualSummon.chosen.includes(key) ? s.ritualSummon.chosen.filter(k => k !== key) : [...s.ritualSummon.chosen, key] } } : null)
        return (
            <PickCardsDialog
                title={`Ritual Summon ${monster.name}`}
                subtitle={`${spell ? `With ${spell.card.name}: ` : ""}${spell && ritualFromDeck(spell.card) ? "Send Normal Monsters from your Deck" : "Tribute monsters"} whose Levels add up to ${requirementWords(requirement)}.`}
                sections={[
                    { title: "Your hand", items: fromHand.map(i => ({ ...i, note: level(i.card) })) },
                    { title: "Your monsters", items: fromField.map(i => ({ ...i, note: i.card.set ? "Face-down" : level(i.card) })) },
                    ...(fromTheirs.length ? [{ title: "Your opponent's monsters", items: fromTheirs.map(i => ({ ...i, note: level(i.card) })) }] : []),
                    ...(fromDeck.length ? [{ title: "Normal Monsters in your Deck", items: fromDeck.map(i => ({ ...i, note: level(i.card) })) }] : []),
                    ...(fromGrave.length ? [{ title: "Banish from your graveyard", items: fromGrave.map(i => ({ ...i, note: level(i.card) })) }] : []),
                ]}
                chosen={chosen}
                onToggle={toggle}
                status={`Levels chosen: ${total} of ${requirementWords(requirement)}`}
                ready={ready}
                confirmTitle="Ritual Summon"
                onConfirm={this.confirmRitualSummon}
                onCancel={() => this.setState({ ritualSummon: null })}
            />
        )
    }
    // ---- Synchro Summons (see utils/synchro.js) ----
    // A monster of yours in the zone the Synchro Monster was dropped on is chosen to start with.
    beginSynchroSummon = (card, index) => {
        const m1 = this.state[this.state.thisBoard].m1
        const here = m1[index]
        const usable = here && here.exists && here.user === this.props.user.username && !synchroMaterialProblem(here)
        Haptics.impactAsync("medium")
        this.setState({ synchroSummon: { card, index, requirement: synchroRequirement(card), chosen: usable ? [index] : [] } })
    }
    toggleSynchroMaterial = async (index) => {
        const { synchroSummon, thisBoard } = this.state
        if (!synchroSummon) return
        if (synchroSummon.chosen.includes(index)) {
            return this.setState({ synchroSummon: { ...synchroSummon, chosen: synchroSummon.chosen.filter(i => i !== index) } })
        }
        const card = this.state[thisBoard].m1[index]
        if (!card || !card.exists) return
        const problem = synchroMaterialProblem(card)
        if (problem) {
            const useIt = await new Promise(resolve => Alert.alert("Use as Synchro Material?", `${card.name} ${problem}. Use it anyway?`, [
                { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
                { text: "Use It", onPress: () => resolve(true) },
            ], { cancelable: true, onDismiss: () => resolve(false) }))
            if (!useIt) return
        }
        Haptics.selectionAsync()
        // The summon may have been cancelled while the question was open.
        this.setState(s => s.synchroSummon ? { synchroSummon: { ...s.synchroSummon, chosen: [...s.synchroSummon.chosen, index] } } : null)
    }
    cancelSynchroSummon = () => this.setState({ synchroSummon: null })
    synchroMaterials = () => {
        const { synchroSummon, thisBoard } = this.state
        const m1 = this.state[thisBoard].m1
        const hand = this.state[thisBoard].hand || []
        return asDeclaredType([...synchroSummon.chosen.filter(i => m1[i] && m1[i].exists).map(i => m1[i]), ...(synchroSummon.fromHand || []).filter(i => hand[i]).map(i => ({ ...hand[i], fromHand: true })), ...(synchroSummon.lent && this.synchroLent() ? [this.synchroLent().card] : [])], this.state.duel && this.state.duel.turn)
    }
    // Synchro Material: the monster of your opponent's you can use this turn, as if you controlled it.
    synchroLent = () => {
        const { duel, thatBoard } = this.state
        const row = ((this.state[thatBoard] || {}).m1 || []).map(z => (z && z.card ? z.card : z))
        const index = row.findIndex(c => c && c.exists && !c.set && duel && c.synchroLent === `${this.props.user.username}:${duel.turn}`)
        return index >= 0 && !synchroMaterialProblem(row[index]) ? { card: row[index], index } : null
    }
    // Mara of the Nordic Alfar, T.G. Cyber Magician...: the other materials from the hand.
    synchroHandOptions = () => {
        const { synchroSummon, thisBoard } = this.state
        const m1 = this.state[thisBoard].m1
        return handMaterials(synchroSummon.chosen.map(i => m1[i]).filter(c => c && c.exists), synchroSummon.card, this.state[thisBoard].hand)
    }
    chooseSynchroHand = async () => {
        const options = this.synchroHandOptions().map(({ card, index }) => ({ key: `mine:hand:${index}`, card, side: "mine", zone: "hand", index }))
        const { synchroSummon } = this.state
        this.setState({ synchroSummon: { ...synchroSummon, asking: true } })
        const keys = await this.pickCards({ title: `Synchro Summon ${synchroSummon.card.name}`, question: "Use which monsters in your hand as Synchro Materials?", options, n: options.length, upTo: true })
        this.setState(s => s.synchroSummon ? { synchroSummon: { ...s.synchroSummon, asking: false, ...(keys ? { fromHand: options.filter(o => keys.includes(o.key)).map(o => o.index) } : {}) } } : null)
    }
    confirmSynchroSummon = () => {
        const { synchroSummon } = this.state
        if (!synchroSummon) return
        const problems = synchroProblems(synchroSummon.card, this.synchroMaterials(), synchroSummon.requirement)
        if (!problems.length) return this.finishSynchroSummon()
        Alert.alert("Synchro Summon anyway?", problems.join(" "), [
            { text: "Cancel", style: "cancel" },
            { text: "Summon Anyway", onPress: this.finishSynchroSummon },
        ])
    }
    // Contact Fusion: confirm, move the materials (banished, or shuffled into the Deck) and place it.
    contactFusionSummon = async (card, index, found) => {
        const { thisBoard } = this.state
        const board = this.state[thisBoard]
        const m1 = [...board.m1]
        const mats = found.picks.map(i => (m1[i] && m1[i].card ? m1[i].card : m1[i]))
        const verb = found.how === "banish" ? "Banish" : "Shuffle"
        const where = found.how === "banish" ? "" : " into the Deck"
        const ok = await this.askChoice(`Contact Fusion ${card.name}?`, `${verb} ${mats.map(c => c.name).join(" and ")} from your field${where} to Special Summon ${card.name}. (You don't use Polymerization.)`, ["Summon"])
        if (ok !== 0) return
        const position = await this.askPosition(card.name)
        if (!position) return
        const empty = () => ({ card: { defenseMode: false, exists: false } })
        const banishedZone = [...(board.banishedZone || [])]
        const graveyard = [...(board.graveyard || [])]
        const toDeck = []
        for (const i of found.picks) {
            const [plain, ...attached] = asTributed(m1[i] && m1[i].card ? m1[i].card : m1[i])
            if (found.how === "banish") banishedZone.push(plain)
            else toDeck.push(plain)
            graveyard.push(...attached)
            m1[i] = empty()
        }
        const free = (i) => !(m1[i] && m1[i].exists)
        const target = [index, ...found.picks, 1, 2, 3, 4, 5].find(free)
        m1[target] = { ...card, exists: true, set: false, defensePosition: position === "defense", user: this.props.user.username, specialSummoned: true, materialsUsed: mats.map(c => ({ id: c.id, name: c.name, atk: Number(c.atk) || 0 })) }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        try {
            await this.deckOp("take", { pile: "extraDeck", id: card.id, uid: card.uid })
            for (const back of toDeck) await this.deckOp("put", { pile: /Fusion|Synchro|XYZ/.test(back.type || "") ? "extraDeck" : "mainDeck", card: back, position: "shuffle" })
            await this.updateDuel({ [`${thisBoard}.m1`]: m1, [`${thisBoard}.banishedZone`]: banishedZone, [`${thisBoard}.graveyard`]: graveyard,
                "duel.event": { by: this.props.user.username, kind: "contact", how: found.how, name: card.name, materials: mats.map(c => c.name) } })
        } catch (error) {
            Alert.alert("Couldn't Contact Fusion the monster", error.message)
        }
    }
    finishSynchroSummon = async () => {
        if (!this.state.synchroSummon) return
        const position = await this.summonPosition("synchroSummon", this.state.synchroSummon.card)
        if (!position) return
        const { synchroSummon, thisBoard } = this.state
        if (!synchroSummon) return
        const { card, index, chosen } = synchroSummon
        const board = this.state[thisBoard]
        const m1 = [...board.m1]
        const empty = () => ({ card: { defenseMode: false, exists: false } })
        const materials = this.synchroMaterials()
        const lent = synchroSummon.lent ? this.synchroLent() : null
        // It goes where it was dropped, or into a material's zone or an empty one.
        const free = (i) => !(m1[i] && m1[i].exists) || chosen.includes(i)
        const target = [index, ...chosen, 1, 2, 3, 4, 5].find(i => i != null && free(i)) // no zone yet: Urgent Tuning
        if (target == null) return Alert.alert("No free Monster Zone", "Choose its materials, or free up a Monster Zone first.")
        this.setState({ synchroSummon: null })
        const graveyard = [...board.graveyard]
        for (const i of chosen) {
            if (m1[i] && m1[i].exists) graveyard.push(...asTributed(m1[i]).map(c => c && sameCopy(c, m1[i]) ? { ...c, usedAsMaterial: "synchro", materialFor: { name: card.name, attribute: card.attribute, race: card.race } } : c))
            m1[i] = empty()
        }
        const fromHand = synchroSummon.fromHand || []
        for (const i of fromHand) if (board.hand[i]) graveyard.push({ ...board.hand[i], usedAsMaterial: "synchro", materialFor: { name: card.name, attribute: card.attribute, race: card.race } })
        // De-Synchro: the monster remembers what it was Synchro Summoned with.
        // Eccentric Boy: the Synchro Monster's effects are negated, and it's banished when it leaves.
        const eccentric = materials.some(c => c.name === "Eccentric Boy" && !c.negated)
        m1[target] = { ...card, exists: true, set: false, defensePosition: position === "defense", ...(eccentric ? { negated: true, banishWhenLeaves: true } : {}), user: this.props.user.username, materialsUsed: materials.map(c => ({ id: c.id, name: c.name, atk: Number(c.atk) || 0, attribute: c.attribute || null, ...(isTuner(c) ? { tuner: true } : {}) })) }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        try {
            await this.deckOp("take", { pile: "extraDeck", id: card.id, uid: card.uid })
            const fields = { [`${thisBoard}.m1`]: m1, [`${thisBoard}.graveyard`]: graveyard }
            if (lent) {
                const other = this.state.thatBoard
                fields[`${other}.m1`] = this.state[other].m1.map((c, i) => (i === lent.index ? empty() : c))
                // One that is yours goes to your own graveyard.
                const sent = asTributed(lent.card).map(c => c && sameCopy(c, lent.card) ? { ...c, usedAsMaterial: "synchro", materialFor: { name: card.name, attribute: card.attribute, race: card.race } } : c)
                if (lent.card.user === this.props.user.username) graveyard.push(...sent)
                else fields[`${other}.graveyard`] = [...(this.state[other].graveyard || []), ...sent]
            }
            if (fromHand.length) fields[`${thisBoard}.hand`] = board.hand.filter((_, i) => !fromHand.includes(i))
            if (materials.length) fields["duel.event"] = { by: this.props.user.username, kind: "synchro", name: card.name, materials: materials.map(c => c.name) }
            await this.updateDuel(fields)
        } catch (error) {
            Alert.alert("Couldn't Synchro Summon the monster", error.message)
        }
    }
    // The Synchro Summon controls: a bar with what the card needs and the Levels chosen so far,
    // and a tap target over each of your monsters.
    renderSynchroSummon = () => {
        const { synchroSummon, thisBoard, coords } = this.state
        const { card, chosen, requirement } = synchroSummon
        const m1 = this.state[thisBoard].m1
        const offset = this.rootOffset || { x: 0, y: 0 }
        const { height } = styles.viewStyles
        const materials = this.synchroMaterials()
        const tuners = materials.filter(isTuner).length
        const total = levelTotal(materials, card)
        const level = Number(card.level) || 0
        const fits = materials.length > 0 && !synchroProblems(card, materials, requirement).length
        return (
            <React.Fragment>
                {coords.filter(z => z.location[0] === "m1").map(({ location: [, index], coords: c }) => {
                    const isChosen = chosen.includes(index)
                    const mine = m1[index] && m1[index].exists && m1[index].user === this.props.user.username
                    const usable = mine && !synchroMaterialProblem(m1[index])
                    return (
                        <RNTouchableOpacity key={index} activeOpacity={0.6} onPress={() => this.toggleSynchroMaterial(index)}
                            accessibilityLabel={`Monster Zone ${index}${isChosen ? ", chosen as a Synchro Material" : ""}`}
                            style={{ position: "absolute", zIndex: 60, ...overTile(c.x - offset.x, c.y - offset.y - height), borderWidth: isChosen || usable ? 3 : 0, borderColor: isChosen ? palette.cyan : "rgba(0, 243, 255, 0.4)", backgroundColor: isChosen ? "rgba(0, 243, 255, 0.18)" : "transparent" }}>
                            {isChosen && <Text style={{ position: "absolute", top: -18, alignSelf: "center", fontSize: 11, fontWeight: "bold", color: palette.cyan }}>{isTuner(m1[index]) ? "Tuner" : "Material"}</Text>}
                        </RNTouchableOpacity>
                    )
                })}
                <DuelWindow style={{ position: "absolute", zIndex: 70, top: TOP_INSET + 8, left: 64, right: 8, padding: 12 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: "bold" }}>{`Synchro Summon ${card.name}`}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 14, marginTop: 4 }}>{`Needs ${requirementText(requirement)}, Levels adding up to ${level}. Tap your monsters to choose them.`}</Text>
                    <Text style={{ color: fits ? colors.accent : colors.text, fontSize: 14, fontWeight: "bold", marginTop: 6 }}>{`Chosen: ${tuners} Tuner${tuners === 1 ? "" : "s"} + ${materials.length - tuners} non-Tuner${materials.length - tuners === 1 ? "" : "s"} · Levels ${total} of ${level}`}</Text>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 10 }}>
                        <DuelButton size="small" variant="text" title="Cancel" onPress={this.cancelSynchroSummon} />
                        {this.synchroHandOptions().length > 0 && <DuelButton size="small" variant="text" title="From Hand" onPress={this.chooseSynchroHand} />}
                        {this.synchroLent() && <DuelButton size="small" variant="text" title={synchroSummon.lent ? "Don't Use Theirs" : "Use Theirs"} onPress={() => this.setState({ synchroSummon: { ...synchroSummon, lent: !synchroSummon.lent } })} />}
                        <DuelButton size="small" title="Synchro Summon" onPress={this.confirmSynchroSummon} />
                    </View>
                </DuelWindow>
            </React.Fragment>
        )
    }
    renderTributeSummon = () => {
        const { tributeSummon, thisBoard, coords } = this.state
        const { card, chosen, needed, set } = tributeSummon
        const m1 = this.state[thisBoard].m1
        const offset = this.rootOffset || { x: 0, y: 0 }
        const { height } = styles.viewStyles
        const what = set ? "Set" : "Summon"
        const skip = canSkipTributes(card, this.state[thisBoard], this.state[this.state.thatBoard], (this.state.duel || {}).turn) || this.freeVampire(card) ? " Its text also lets you summon it with none." : necroshadeIndex(card, (this.state[thisBoard] || {}).graveyard, set) >= 0 ? " Elemental HERO Necroshade in your graveyard lets you summon it with none." : ""
        return (
            <React.Fragment>
                {coords.filter(z => z.location[0] === "m1").map(({ location: [, index], coords: c }) => {
                    const isChosen = chosen.includes(index)
                    const hasMonster = m1[index] && m1[index].exists
                    return (
                        <RNTouchableOpacity key={index} activeOpacity={0.6} onPress={() => this.toggleTribute(index)}
                            accessibilityLabel={`Monster Zone ${index}${isChosen ? ", chosen to Tribute" : ""}`}
                            style={{ position: "absolute", zIndex: 60, ...overTile(c.x - offset.x, c.y - offset.y - height), borderWidth: isChosen || hasMonster ? 3 : 0, borderColor: isChosen ? palette.cyan : "rgba(0, 243, 255, 0.4)", backgroundColor: isChosen ? "rgba(0, 243, 255, 0.18)" : "transparent" }}>
                            {isChosen && <Text style={{ position: "absolute", top: -18, alignSelf: "center", fontSize: 11, fontWeight: "bold", color: palette.cyan }}>Tribute</Text>}
                        </RNTouchableOpacity>
                    )
                })}
                <DuelWindow style={{ position: "absolute", zIndex: 70, top: TOP_INSET + 8, left: 64, right: 8, padding: 12 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: "bold" }}>{`Tribute ${what} ${card.name}`}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 14, marginTop: 4 }}>{`Needs ${needed} Tribute${needed === 1 ? "" : "s"}.${skip} Tap your monsters to choose them: ${chosen.length} chosen.${tributeSummon.theirs != null ? ` Soul Exchange: ${this.state[this.state.thatBoard].m1[tributeSummon.theirs].name} is Tributed too.` : ""}`}</Text>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 10 }}>
                        <DuelButton size="small" variant="text" title="Cancel" onPress={this.cancelTributeSummon} />
                        {tributeSummon.castle != null && <DuelButton size="small" variant="text" title="Tribute Castle" onPress={() => this.finishTributeSummon({ castle: tributeSummon.castle })} />}
                        <DuelButton size="small" title={`Tribute ${what}`} onPress={this.confirmTributeSummon} />
                    </View>
                </DuelWindow>
            </React.Fragment>
        )
    }
    // The Xyz Summon controls: a bar saying what the card needs, and a tap target over each of
    // your Monster Zones (gold: chosen, blue: fits the card's text).
    renderXyzSummon = () => {
        const { xyzSummon, thisBoard, coords } = this.state
        const { card, anchor, chosen, requirement } = xyzSummon
        const m1 = this.state[thisBoard].m1
        const offset = this.rootOffset || { x: 0, y: 0 }
        const { height } = styles.viewStyles
        const what = requirement.overlay ? requirement.text : requirement.level ? `${countText(requirement)} Level ${requirement.level} monsters` : "its Xyz Materials"
        return (
            <React.Fragment>
                {coords.filter(z => z.location[0] === "m1").map(({ location: [, index], coords: c }) => {
                    const isChosen = chosen.includes(index)
                    const fits = m1[index] && m1[index].exists && !materialProblem(m1[index], requirement)
                    return (
                        <RNTouchableOpacity key={index} activeOpacity={0.6} onPress={() => this.toggleXyzMaterial(index)}
                            accessibilityLabel={`Monster Zone ${index}${isChosen ? ", chosen" : ""}`}
                            style={{ position: "absolute", zIndex: 60, ...overTile(c.x - offset.x, c.y - offset.y - height), borderWidth: isChosen || fits ? 3 : 0, borderColor: isChosen ? palette.cyan : "rgba(0, 243, 255, 0.4)", backgroundColor: isChosen ? "rgba(0, 243, 255, 0.18)" : "transparent" }}>
                            {index === anchor && <Text style={{ position: "absolute", top: -18, alignSelf: "center", fontSize: 11, fontWeight: "bold", color: palette.cyan }}>{card.name.length > 14 ? "Xyz" : card.name}</Text>}
                        </RNTouchableOpacity>
                    )
                })}
                <DuelWindow style={{ position: "absolute", zIndex: 70, top: TOP_INSET + 8, left: 64, right: 8, padding: 12 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: "bold" }}>{`Xyz Summon ${card.name}`}</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 14, marginTop: 4 }}>{`Needs ${what}. Tap your monsters to choose them: ${chosen.length} chosen.`}</Text>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 10 }}>
                        <DuelButton size="small" variant="text" title="Cancel" onPress={this.cancelXyzSummon} />
                        <DuelButton size="small" title="Xyz Summon" onPress={this.confirmXyzSummon} />
                    </View>
                </DuelWindow>
            </React.Fragment>
        )
    }
    // What the examined card's text restricts (shared/restrictions.js); nothing for a card that's
    // face-down and not yours.
    examinedRestrictions = () => {
        const card = this.state.examinedCard
        if (!card || (card.set && card.user && card.user !== this.props.user.username)) return []
        const { thisBoard, thatBoard } = this.state
        // On the field, the conditional ones are worked out from its controller's side.
        const mine = !card.user || card.user === this.props.user.username
        const context = { own: this.state[mine ? thisBoard : thatBoard], other: this.state[mine ? thatBoard : thisBoard] }
        return describeRestrictions(card, this.state.duel && this.state.duel.turn, context)
    }
    // The card window (CardDetail), with what you can do with the card. It closes before the choice
    // runs, so the questions an effect asks don't open underneath it.
    openCardDetail = (actions) => this.setState({ examinePopupVisible: true, examineActions: this.promptMinimized() ? [] : actions })
    closeCardDetail = () => this.setState({ examinePopupVisible: false })
    runCardAction = async (action) => {
        this.closeCardDetail()
        await this.cardDetailGone()
        action.run()
    }
    // Holding a card opens its window; if that finger then moves, it's a drag, so the window goes.
    closeCardForDrag = () => {
        if (this.state.examinePopupVisible) this.closeCardDetail()
    }
    // iOS drops a menu or window opened while another is still closing: wait for that first.
    cardDetailGone = () => new Promise(done => {
        const check = () => {
            const left = this.state.examinePopupVisible ? 50 : (this.dialogClosedAt || 0) + 400 - Date.now()
            if (left > 0) setTimeout(check, left)
            else done()
        }
        // The state has settled by the next tick.
        setTimeout(check, 0)
    })
    // Where the card being looked at is, and its ATK and DEF now if it's a monster on the field.
    examinedPlace = () => {
        const card = this.state.examinedCard
        const { thisBoard, thatBoard } = this.state
        const same = (c) => c && (c === card || (c.uid && c.uid === card.uid))
        for (const [key, whose] of [[thisBoard, "Your"], [thatBoard, `${(this.state.opponentData && this.state.opponentData.username) || "Opponent"}'s`]]) {
            const board = this.state[key]
            if (!card || !board) continue
            const at = (board.m1 || []).findIndex(c => same(c) && c.exists)
            if (at > 0) return { place: `${whose} Monster Zone ${at}`, stats: card.set ? null : this.statsAt(key, at) }
            const st = (board.st || []).findIndex(c => same(c) && c.exists)
            if (st > 0) return { place: st === 6 ? `${whose} Field Zone` : `${whose} Spell & Trap Zone ${st}`, stats: null }
            for (const [pile, name] of [["hand", "hand"], ["graveyard", "graveyard"], ["banishedZone", "banished cards"]]) {
                if ((Array.isArray(board[pile]) ? board[pile] : []).some(same)) return { place: `${whose} ${name}`, stats: null }
            }
        }
        const piles = { MainDeckView: "Your Deck", ExtraDeckView: "Your Extra Deck" }
        return { place: piles[this.state.examinedPopup] || null, stats: null }
    }
    // Your Monster Zones an Xyz Summon of this card can start on: none when you don't have enough
    // materials for it, so it's placed by a card effect instead.
    xyzStarts = (card) => {
        const m1 = this.state[this.state.thisBoard].m1
        const phase = this.state.duel && this.state.duel.phase
        const fitting = [1, 2, 3, 4, 5].map(i => {
            const { requirement } = xyzRequirementFor(card, m1[i], { phase })
            return { i, requirement, fits: !!(m1[i] && m1[i].exists) && !materialProblem(m1[i], requirement) }
        }).filter(z => z.fits)
        const onTop = fitting.filter(z => z.requirement.overlay)
        const usual = fitting.filter(z => !z.requirement.overlay)
        return (usual.length && usual.length >= usual[0].requirement.min ? usual : onTop).map(z => z.i)
    }
    // The ways to play the card being looked at (utils/playOptions.js), as its window's buttons: the
    // app picks the zone, and the move is the one a drag to it makes.
    playActions = (card, zoneLocation, popup) => {
        const { thisBoard, thatBoard, duel } = this.state
        const board = this.state[thisBoard]
        if (!card || !board || zoneLocation || card.exists) return []
        const mine = isTokenCard(card) || card.user === this.props.user.username
        const from = popup || (mine && (board.hand || []).some(c => c && sameCopy(c, card)) ? "hand" : null)
        // Your opponent's graveyard is the only pile of theirs you can take a card from.
        const theirGraveyard = popup === "SendToGraveyard" && board.requestingAccessToGraveyard && board.requestingAccessToGraveyard.approved
        if (!from || !duel || duel.result || (!mine && !theirGraveyard)) return []
        const options = playOptions({
            card, from, board, mine,
            tributes: from === "hand" && /Monster/.test(card.type || "") && tributesNeeded(card) - fewerTributes(this.roomNow(), card, thisBoard) > 0,
            materials: from === "ExtraDeckView" && isXyzMonster(card) ? this.xyzStarts(card) : [],
            trapFromHand: from === "hand" && isTrapCard(card) && (trapActivatesFromHand(card, board) || this.trapFromHand(card)),
        })
        // The next thing you'd do from the hand or the Extra Deck is play it; from a pile it may not be.
        const main = from === "hand" || from === "ExtraDeckView"
        return options.map(({ label, type, zone }, i) => ({
            label, primary: main && i === 0,
            run: () => from === "hand"
                ? this.manageCardInHand(type === "RitualSummon" ? "Ritual Summon" : type.replace(/([a-z])([A-Z])/g, "$1 $2"), zone, card)
                : this.manageCardInPopup([from, 0], zone, card, { set: type === "Set", askPosition: type === "SpecialSummon" && !isTokenCard(card) }),
        }))
    }
    // popup: the pile popup the card was tapped in ("MainDeckView" for the Deck), if any.
    examineCard = (examinedCard, zoneLocation = null, popup = null) => {
        console.log("what we have to work with ...", zoneLocation)
        this.setState({ examinedCard, examinedPopup: popup })
        console.log("card to be examined", examinedCard)
        //beans beans
        //determine if card's desc property contains the word "Counter" or "counter"
        //if so, present actionSheet asking whether they'd like to examine the card or add counter or remove counter

        // Only a card in a zone can hold counters, not one in a pile or the hand.
        const canHoldCounters = !!zoneLocation && /counter/i.test(examinedCard["desc"])
        const isOwnedByRequester = examinedCard['user'] === this.props.user.username
        if (!examinedCard["counters"]) examinedCard["counters"] = 0
        const hasZeroCounters = canHoldCounters && examinedCard["counters"] === 0
        const isOnField = examinedCard["exists"]
        console.log("the card in question", canHoldCounters)
        const canDetach = isOwnedByRequester && isOnField && zoneLocation && (examinedCard.xyzMaterials || []).length > 0
        const canAttach = isOwnedByRequester && isOnField && !!zoneLocation && zoneLocation[0] === "m1" && attachOptions(this.state[this.state.thisBoard], zoneLocation[1], examinedCard).length > 0
        // A face-up card of yours whose effect changes ATK/DEF until the end of the turn.
        // A card of yours whose effect the app can carry out (server/shared/card-actions.js), or
        // that changes ATK/DEF until the end of the turn: face-up on the field, or in your hand,
        // graveyard or banished cards.
        const where = popup === "MainDeckView" && isOwnedByRequester ? { side: "mine", zone: "mainDeck", id: examinedCard.id, card: examinedCard } : this.selfOf(examinedCard, zoneLocation)
        // Fusion Gate: "The turn player can ...", with either player's.
        const shared = !isOwnedByRequester && isOnField && !examinedCard.set && !examinedCard.negated && examinedCard.name === "Fusion Gate" && this.state.duel && this.state.duel.turnPlayer === this.props.user.username
        if (shared) {
            this.openCardDetail([{ label: "Use Effect", run: () => this.runEffect(examinedCard, parseActions(examinedCard).effects[0], null) }])
            return
        }
        const play = this.playActions(examinedCard, zoneLocation, popup)
        const canUseEffect = isOwnedByRequester && !!where && !(isOnField && examinedCard.set)
            && (effectsUsableFrom(examinedCard, where.zone).length > 0 || (isOnField && zoneLocation && parseTemporaryBoosts(examinedCard).length > 0))
        // A card of yours in the Deck, graveyard or banished: move it with a tap instead of dragging it.
        const pileMoves = isOwnedByRequester && where && where.zone === "mainDeck" ? ["Add to Hand", "Send to Graveyard", "Banish"]
            : isOwnedByRequester && where && !isOnField && (where.zone === "graveyard" || where.zone === "banished")
            ? [where.zone === "graveyard" ? "Banish" : "Send to Graveyard", isExtraDeckCard(examinedCard) ? "Return to Extra Deck" : "Add to Hand", ...(isExtraDeckCard(examinedCard) ? [] : ["Shuffle into Deck"])]
            : []
        if ((canHoldCounters || canDetach || canAttach || canUseEffect || pileMoves.length) && isOwnedByRequester && (isOnField || canUseEffect || pileMoves.length)) {
            const options = []
            if (canUseEffect) options.push("Use Effect")
            options.push(...pileMoves)
            if (canDetach) options.push("Detach Material")
            if (canAttach) options.push("Attach Material")
            // A Gemini monster face-up on your field: Normal Summon it again to give it its effects.
            if (isOnField && zoneLocation && zoneLocation[0] === "m1" && !examinedCard.set && isGemini(examinedCard) && !examinedCard.geminiActive) options.push("Gemini Summon")
            if (canHoldCounters) options.push("Add Counter")
            if (canHoldCounters && !hasZeroCounters) options.push("Remove Counter")
            const act = async (option) => {
                if (pileMoves.includes(option)) {
                    this.movePileCard(examinedCard, where, option)
                } else if (option === "Use Effect") {
                    this.useCardEffect(examinedCard, zoneLocation)
                } else if (option === "Gemini Summon") {
                    this.geminiSummon(examinedCard, zoneLocation)
                } else if (option === "Detach Material") {
                    this.detachXyzMaterial(zoneLocation, examinedCard)
                } else if (option === "Attach Material") {
                    this.attachXyzMaterial(zoneLocation, examinedCard)
                } else if (option === "Add Counter") {
                    let [cardZone, cardZoneIndex] = zoneLocation
                    let board = this.state.thisBoard
                    let boardCopy = { ...this.state[board] }
                    let linkZoneCopy = [...this.state.linkZones]
                    examinedCard.counters++
                    if (cardZone === "linkZone") {
                        linkZoneCopy[cardZoneIndex] = examinedCard
                        await alterLinkZone({ location: ["linkZones"], updates: linkZoneCopy, hostUsername: this.state.hostedBy })
                    } else {
                        boardCopy[cardZone][cardZoneIndex] = examinedCard
                        await alterBoard({ location: [board, cardZone], zone: boardCopy[cardZone], hostUsername: this.state.hostedBy })
                    }
                    //beans beans beans
                    console.log("we wanna add a counter")
                } else if (option === "Remove Counter") {
                    let [cardZone, cardZoneIndex] = zoneLocation
                    let board = this.state.thisBoard
                    let boardCopy = { ...this.state[board] }
                    let linkZoneCopy = [...this.state.linkZones]
                    examinedCard.counters--
                    if (cardZone === "linkZone") {
                        linkZoneCopy[cardZoneIndex] = examinedCard
                        await alterLinkZone({ location: ["linkZones"], updates: linkZoneCopy, hostUsername: this.state.hostedBy })
                    } else {
                        boardCopy[cardZone][cardZoneIndex] = examinedCard
                        await alterBoard({ location: [board, cardZone], zone: boardCopy[cardZone], hostUsername: this.state.hostedBy })
                    }
                    console.log("we wanna remove a counter")
                }
            }
            this.openCardDetail([...play, ...options.map(label => ({ label, run: () => act(label) }))])
        } else {
            this.openCardDetail(play)
        }

    }
    // Convulsion of Nature: the top card of a Deck lying upside down, which both players see (board.deckTop).
    showDeckTop = (board) => {
        const card = (this.state[board] || {}).deckTop
        if (!card) return
        this.setState({ examinedCard: { counters: 0, ...card }, examinedPopup: null })
        this.openCardDetail([])
    }
    presentDeckOptions = () => {
        if (this.state.mainDeck.length > 0) {
            let options = ["Cancel", ...(this.promptMinimized() ? [] : ["Draw", "Shuffle", "Mill"]), "View", ...((this.state[this.state.thisBoard] || {}).deckTop ? ["See Top Card"] : [])]
            showMenu(
                {
                    title: "Your Deck",
                    options: options,
                    cancelButtonIndex: 0
                },
                index => index !== 0 && this.manageCardInDeck(options[index])
            );
        }
    }
    // Tell the duel log a player looked at one of their zones (the server writes the line).
    logView = (zone, owner = this.props.user.username) => {
        if (!this.state.duel || !this.state.opponent) return
        this.updateDuel({ "duel.view": { by: this.props.user.username, zone, owner } }).catch(error => console.log("view log failed", error))
    }
    toggleExtraDeckPopup = () => {
        if (!this.state.extraDeckPopupVisible) this.logView("extraDeck")
        this.setState({ extraDeckPopupVisible: !this.state.extraDeckPopupVisible, pileGridPage: 0 })
    }
    manageCardInDeck = async (type) => {
        if (type === "See Top Card") {
            this.showDeckTop(this.state.thisBoard)
        } else if (type === "Draw") {
            await this.drawFromDeck()
        } else if (type === "Shuffle") {
            this.shuffleDeck()
        } else if (type === "Mill") {
            await this.millCard()
        } else if (type === "View") {
            await this.toggleMainDeckPopup()
        }
    }
    toggleMainDeckPopup = async () => {
        if (!this.state.mainDeckPopupVisible) this.logView("mainDeck")
        this.setState({ mainDeckPopupVisible: !this.state.mainDeckPopupVisible, pileGridPage: 0, showDrawOrder: false, deckDrawOrder: null })
    }
    dismissMainDeckPopup = () => {
        this.setState({ mainDeckPopupVisible: false })
    }
    // This player's board, or null until the room's first update has arrived. The pile buttons
    // are pressable as soon as the screen opens, and an error in their handlers closes the app.
    myBoard = () => (this.state.boardsRetrieved && this.state.thisBoard && this.state[this.state.thisBoard]) || null
    toggleGraveyardPopup = async () => {
        const board = this.myBoard()
        if (!board) return
        if (board.requestingAccessToGraveyard && board.requestingAccessToGraveyard.approved) {
            await this.dismissRequestAccessToGraveyard()
            this.setState({ graveyardPopupVisible: false })
        } else {
            if (!this.state.graveyardPopupVisible) this.logView("graveyard")
            this.setState({ graveyardPopupVisible: !this.state.graveyardPopupVisible })
        }
    }
    millCard = () => this.deckOp("mill").catch(error => Alert.alert("Couldn't mill a card", error.message))
    // The server shuffles, and logs it.
    shuffleDeck = () => this.deckOp("shuffle").catch(error => Alert.alert("Couldn't shuffle", error.message))
    // Draws the top card into the hand (the server does it). Resolves to the server's answer.
    // reason: "effect" for a card's effect, "deck" for the Deck's Draw button (refused outside the
    // turn's normal draw, code "extra-draw"), "extra" for a draw the player chose to make anyway.
    drawCard = (reason) => this.deckOp("draw", reason ? { reason } : {}).catch(error => {
        if (error.code === "extra-draw") throw error
        Alert.alert("Couldn't draw", error.message)
        return null
    })
    // The Deck's "Draw": the normal draw if it's due, else ask first (a card the app can't carry out may say to draw).
    drawFromDeck = async () => {
        try {
            return await this.drawCard("deck")
        } catch (error) {
            if (error.code !== "extra-draw") throw error
            const choice = await this.askChoice("Draw another card?", `${error.message} Your opponent will see it in the duel log.`, ["Draw for a Card Effect"])
            if (choice === 0) return this.drawCard("extra").catch(e => { Alert.alert("Couldn't draw", e.message); return null })
            return null
        }
    }
    // Double-tapping one of your monsters changes its battle position (see utils/position.js):
    // a face-down monster is Flip Summoned, a face-up one switches between Attack and Defense.
    // When the rules don't allow it now, the player is told why and can go ahead anyway, or turn
    // a face-up monster face-down (as Book of Moon does).
    changeMonsterPosition = async (index) => {
        const { thisBoard, duel } = this.state
        const current = this.state[thisBoard].m1[index]
        // Any monster on your side: one you took control of (Creature Swap) is yours to change too.
        if (!current || !current.exists) return
        const problems = positionProblems(current, index, duel, this.props.user.username, [this.state[thisBoard], this.state[this.state.thatBoard]])
        // A Flip Summon is a Summon: Summon Limit, Rivalry of Warlords and Gozen Match count it.
        if (current.set) problems.push(...fieldRuleProblems(this.roomNow(), this.props.user.username, { kind: "flip", card: current }), ...simpleLockProblems(this.roomNow(), this.props.user.username, { kind: "flip", card: current }))
        let choice = "change"
        if (problems.length) {
            choice = await new Promise(resolve => {
                const buttons = [
                    { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
                    { text: current.set ? "Flip Summon Anyway" : `${changeName(current)} Anyway`, onPress: () => resolve("change") },
                ]
                if (!current.set) buttons.push({ text: "Turn Face-Down (card effect)", onPress: () => resolve("faceDown") })
                Alert.alert(current.set ? "Flip Summon anyway?" : "Change its position anyway?", `${problems.join(" ")} Card effects can change positions at other times.`, buttons, { cancelable: true, onDismiss: () => resolve(null) })
            })
            if (!choice) return
        }
        const latest = this.state[thisBoard].m1[index]
        if (!latest || !latest.exists || !sameCopy(latest, current)) return
        const turn = duel ? { positionTurn: duel.turn } : {}
        let changed, flipSummon = false
        if (choice === "faceDown") changed = { ...latest, set: true, defensePosition: true, ...(duel ? { setTurn: duel.turn } : {}) }
        else ({ card: changed, flipSummon } = nextPosition(latest))
        if (flipSummon && duel) changed = { ...changed, flipSummoned: duel.turn }
        const m1 = [...this.state[thisBoard].m1]
        m1[index] = { ...changed, ...(choice === "faceDown" ? {} : turn) }
        Haptics.impactAsync("medium")
        try {
            await alterBoard({ location: [thisBoard, "m1"], zone: m1, hostUsername: this.state.hostedBy })
        } catch (error) {
            return Alert.alert("Couldn't change its position", error.message)
        }
        // Its FLIP effect is offered by the flip trigger (server/shared/triggers.js), like any other flip.
    }
    flipCardPosition = async (location) => {
        if (this.reviewing()) return


        let [cardZone, cardZoneIndex] = location
        let board = this.state.thisBoard
        let boardCopy = { ...this.state[board] }
        let linkZoneCopy = [...this.state.linkZones]

        let pertinentCard;
        if (cardZone === "linkZone") {
            pertinentCard = linkZoneCopy[cardZoneIndex]
        } else {
            pertinentCard = boardCopy[cardZone][cardZoneIndex]
        }
        if (cardZone === "m1") return this.changeMonsterPosition(cardZoneIndex)
        if (pertinentCard.user !== this.props.user.username) {
            return
        }
        if (cardZone !== "st") {
            if (pertinentCard.set) {
                pertinentCard.set = !pertinentCard.set
            } else if (pertinentCard.defensePosition) {
                pertinentCard.defensePosition = !pertinentCard.defensePosition
            } else {
                pertinentCard.set = !pertinentCard.set
                pertinentCard.defensePosition = !pertinentCard.defensePosition
            }
        } else {
            if (pertinentCard.set) {
                const locked = lockedOut(this.roomNow(), pertinentCard)
                if (locked) return Alert.alert(pertinentCard.name, locked)
                if (!(await this.confirmActivation(pertinentCard, "field"))) return
            }
            pertinentCard.set = !pertinentCard.set
            if (pertinentCard.set && this.state.duel) pertinentCard.setTurn = this.state.duel.turn
        }
        if (cardZone === "linkZone") {
            linkZoneCopy[cardZoneIndex] = pertinentCard
            await alterLinkZone({ location: ["linkZones"], updates: linkZoneCopy, hostUsername: this.state.hostedBy })
        } else {
            boardCopy[cardZone][cardZoneIndex] = pertinentCard
            await alterBoard({ location: [board, cardZone], zone: boardCopy[cardZone], hostUsername: this.state.hostedBy })
            if (cardZone === "st" && !pertinentCard.set && isEquipSpell(pertinentCard) && !pertinentCard.equippedTo && !this.summonsWhatItEquips(pertinentCard)) this.beginEquip(cardZoneIndex)
            else if (cardZone === "st" && !pertinentCard.set && isRitualSpell(pertinentCard)) this.offerRitualFromSpell(pertinentCard, cardZoneIndex)
            else if (cardZone === "st" && !pertinentCard.set) this.useCardEffect(pertinentCard, ["st", cardZoneIndex])
        }





    }
    // Light checking: a Trap Card can't normally be activated the turn it was set. Temple of the
    // Kings lets one be, and Dimension Slice can be after an Xyz Summon, so it's a warning.
    // Light checking (card effects can allow exceptions): a Spell or Trap activated when the rules
    // don't normally allow it (server/shared/card-actions.js activationTimingProblem) asks first.
    confirmActivation = (card, from) => this.prompt(() => new Promise(resolve => {
        const { duel, thisBoard } = this.state
        const temple = (this.state[thisBoard].st || []).some(c => c && c.exists && !c.set && c.name === "Temple of the Kings")
            // Dimension Slice: the turn it was Set too, after an Xyz Summon to your side.
            || (card.name === "Assault Mode Activate" && (this.state[thisBoard].m1 || []).some(c => c && c.exists && !c.set && !c.negated && c.name === "Night Wing Sorceress"))
            || (card.name === "Dimension Slice" && (this.state[thisBoard].m1 || []).some(c => c && c.exists && !c.set && c.specialSummoned && c.summonedTurn === duel.turn && (c.xyzMaterials || []).length > 0))
        const problem = [activationTimingProblem(card, { from, duel, me: this.props.user.username, temple }), ...lockProblems(this.roomNow(), this.props.user.username, { kind: "activate", card, from })].filter(Boolean).join(" ")
        if (!problem) return resolve(true)
        Alert.alert(`Activate ${card.name}?`, `${problem} Activate it anyway?`, [
            { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
            { text: "Activate Anyway", onPress: () => resolve(true) },
        ], { cancelable: true, onDismiss: () => resolve(false) })
    }))
    // Searchlightman: "Your opponent cannot Set any cards" (monsters are checked by confirmSummon).
    confirmSetCard = async (card) => {
        const problems = lockProblems(this.roomNow(), this.props.user.username, { kind: "setCard", card, from: "hand" })
        return !problems.length || (await this.askChoice(`Set ${card.name}?`, problems.join(" "), ["Set Anyway"])) === 0
    }
    // this.dreaming follows the see-through mode at once, unlike this.state, which updates later.
    // Checking this.state here let an interrupted drag (iOS taking the touch away just as the
    // mode turned on) skip turning it off, leaving an invisible popup over the whole screen.
    createInfiniteTsukuyomi = () => {
        if (this.dreaming) return
        this.dreaming = true
        this.clearPopupZoneBackgrounds()
        this.fadePopupTo(150)
        this.setState({ inDreamState: true, popupOverlayOpacity: 0, popupBackgroundColor: "transparent", overlayBackgroundColor: "transparent", popupFontColor: "transparent" })
    }
    dispelInfiniteTsukuyomi = () => {
        if (!this.dreaming) return
        this.dreaming = false
        this.fadePopupTo(0)
        this.setState({ inDreamState: false, popupOverlayOpacity: 0.5, popupBackgroundColor: colors.surface, overlayBackgroundColor: "black", popupFontColor: colors.text })
    }
    // Dragging a card from a popup down toward the field turns the popup see-through
    // (the "dream state"). Dropping it there closes the popup, but nothing turned that mode
    // off, so the next popup opened see-through with its cards invisible. Reset it, without
    // the fade, once a popup has finished closing.
    endDreamState = () => {
        if (!this.state.inDreamState && !this.dreaming) return
        this.dreaming = false
        this.popupBackgroundColor.stopAnimation()
        this.popupBackgroundColor.setValue(0)
        this.setState({ inDreamState: false, popupOverlayOpacity: 0.5, popupBackgroundColor: colors.surface, overlayBackgroundColor: "black", popupFontColor: colors.text })
    }
    fadePopupTo = (toValue) => {
        Animated.timing(this.popupBackgroundColor, { toValue, duration: 1000, useNativeDriver: false }).start()
    }
    inviteBot = async (level) => {
        if (this.state.invitingBot || this.state.botInvited) return
        this.setState({ invitingBot: level })
        try {
            await inviteBot(this.props.user.username, this.state.hostedBy, level)
            this.setState({ invitingBot: false, botInvited: true })
            // If the bot hasn't joined in 30 s, let the player try again.
            this.botInviteTimer = setTimeout(() => { if (!this.state.opponent) this.setState({ botInvited: false }) }, 30000)
        } catch (err) {
            this.setState({ invitingBot: false })
            Alert.alert("Couldn't start the bot", err.message)
        }
    }
    onOpponentJoin = () => {
        Animated.timing(this.waitingForOpponentViewOpacity, {
            toValue: 0,
            duration: 1000
        }).start();
        setNativeProps(this.waitingForOpponentView, {
            zIndex: -100
        })
    }
    handleDeckLongPress = () => {
        if (this.myBoard() && this.state.mainDeck.length > 0) {
            Haptics.impactAsync("heavy")
            this.toggleMainDeckPopup()
        }
    }
    handleGraveyardLongPress = () => {
        const board = this.myBoard()
        if (board && board.graveyard.length > 0) {
            Haptics.impactAsync("heavy")
            this.toggleGraveyardPopup()
        }
    }
    handleBanishedZoneLongPress = () => {
        const board = this.myBoard()
        if (board && board.banishedZone.length > 0) {
            Haptics.impactAsync("heavy")
            this.toggleBanishedZonePopup()
        }
    }
    handleExtraDeckLongPress = () => {
        if (this.myBoard() && this.state.extraDeck.length > 0) {
            Haptics.impactAsync("heavy")
            this.toggleExtraDeckPopup()
        }
    }
    toggleBanishedZonePopup = () => {
        if (!this.state.banishedZonePopupVisible) this.logView("banishedZone")
        this.setState({ banishedZonePopupVisible: !this.state.banishedZonePopupVisible, pileGridPage: 0 })
    }
    stopListeningToRoom = () => {
        if (this.unsubscribeFromRoom) this.unsubscribeFromRoom()
        this.unsubscribeFromRoom = null
        clearInterval(this.roomHeartbeat)
        this.roomHeartbeat = null
    }
    componentWillUnmount() {
        this.closed = true
        setDoubleSwipe(false)
        setDuelOnScreen(null)
        setDuelPlayers(this, null)
        clearTimeout(this.botInviteTimer)
        clearTimeout(this.windowTimer)
        clearTimeout(this.stuckTimer)
        if (this.windowSizeListener) this.windowSizeListener.remove()
        if (this.appStateListener) this.appStateListener.remove()
        this.stopListeningToRoom()
        ShakeEventExpo.removeListener()
        if (activeScreen === this) activeScreen = null
        clearTimeout(this.noticeTimer)
    }
    // There's a duel (or the rest of a Match) to come back to.
    duelGoing = () => {
        const { opponent, duel, match } = this.state
        return !!(opponent && duel && (!duel.result || (match && !match.over)))
    }
    // Home, with the duel left as it is: the server has it, and Dueling Rooms lists it.
    pauseDuel = async () => {
        if (this.leaving) return
        this.leaving = true
        await this.goHome()
    }
    // Leaving ends a duel for both players, so it asks first: "leave", "pause" or null.
    askBeforeLeaving = () => new Promise((resolve) => {
        const rival = this.state.host === this.props.user.username ? this.state.opponent : this.state.host
        Alert.alert(`Leave your duel with ${rival}?`, this.state.hosting ? "It ends for both of you and can't be resumed. Pause it to come back later." : "It stops for both of you, unless you join this room again while it's open. Pause it to come back later.", [
            { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
            { text: "Pause Duel", onPress: () => resolve("pause") },
            { text: "Leave Duel", style: "destructive", onPress: () => resolve("leave") },
        ], { cancelable: true, onDismiss: () => resolve(null) })
    })
    leaveDuel = async () => {
        // Ignore repeat taps; the menu shows "Leaving…" until the room is cleaned up.
        if (this.leaving) return
        if (this.duelGoing()) {
            const answer = await this.askBeforeLeaving()
            if (answer === "pause") return this.pauseDuel()
            if (answer !== "leave" || this.leaving) return
        }
        this.leaving = true
        this.stopListeningToRoom()
        ShakeEventExpo.removeListener()
        if (activeScreen === this) activeScreen = null
        clearTimeout(this.noticeTimer)
        try {
            await leaveDuel({ username: this.props.user.username, room: this.state.hostedBy, hosting: this.state.hosting })
        } catch (error) {
            console.log(error)
        }
        await this.goHome()
    }
    goHome = async () => {
        try {
            const enableAudio = this.props.navigation.getParam('enableAudio', 'NO-ID');
            if (this.props.preferences.musicEnabled) {
                await enableAudio()
            }
        } catch (error) {
            console.log(error)
        }
        this.props.navigation.navigate("HomePage")
    }
    // Looking through your opponent's Graveyard or banished cards is a right, so it opens without asking them.
    showOpponentPile = (zone) => {
        if (!this.state.boardsRetrieved || !this.state.opponent) return
        Haptics.impactAsync("heavy")
        this.logView(zone, this.state.host === this.props.user.username ? this.state.opponent : this.state.host)
        this.setState({ opponentPile: zone })
    }
    // Taking a card out of it still needs their yes: then it opens with cards you can drag.
    requestAccessToOpponentGraveyard = async () => {
        this.setState({ opponentPile: null })
        await requestAccessToGraveyard({ hostUsername: this.state.hostedBy, board: this.state.thatBoard })
    }
    // The asked player says no (the request popup's button, or tapping outside it).
    declineAccessToGraveyard = async () => {
        await dismissRequestAccessToGraveyard({ hostUsername: this.state.hostedBy, board1: this.state.thisBoard, board2: this.state.thatBoard, declinedBy: this.props.user.username })
    }
    dismissRequestAccessToGraveyard = async () => {
        await dismissRequestAccessToGraveyard({ hostUsername: this.state.hostedBy, board1: this.state.thisBoard, board2: this.state.thatBoard })
    }
    approveAccessToGraveyard = async () => {
        await approveAccessToGraveyard({ hostUsername: this.state.hostedBy, board1: this.state.thisBoard, board2: this.state.thatBoard })
    }

    toggleLifePoints = (lifePoints) => {
        console.log("user has ", lifePoints, " life points")
        let { thisBoard } = this.state
        const current = this.state[thisBoard] && this.state[thisBoard].lifePoints
        if (typeof lifePoints === "number" && lifePoints !== current) {
            updateLifePoints({ hostUsername: this.state.hostedBy, location: [thisBoard, "lifePoints"], lifePoints })
        }
        if (this.state.lifePointsCircleExpanded) {
            setNativeProps(this.userInfoView, { right: null })
            this.setState({ lifePointsCircleExpanded: false })
        } else {
            setNativeProps(this.userInfoView, { right: 0 })
            this.setState({ lifePointsCircleExpanded: true })

        }
    }
    highlightCard = async (location) => {
        //make copy of pertinent zone
        //update particular index's highlighted property to true
        //update rest of index's highlighted properties to false
        let zoneCopy = [...this.state[this.state.thatBoard][location[1]]]
        for (let zone of zoneCopy) {
            zone.highlighted = false
        }
        zoneCopy[location[2]].highlighted = true
        console.log(zoneCopy)
        await alterBoard({ hostUsername: this.state.hostedBy, location: [this.state.thatBoard, location[1]], zone: zoneCopy })
        setTimeout(async () => {
            let zoneCopy = [...this.state[this.state.thatBoard][location[1]]]
            zoneCopy[location[2]].highlighted = false
            await alterBoard({ hostUsername: this.state.hostedBy, location: [this.state.thatBoard, location[1]], zone: zoneCopy })
            //if card exists in location, update highlighted property to false and alterboard
            //else: alter zoneCopy to reflect lack of card and alterboard
        }, 3000)
    }
    handleCardFlip = (requestType) => {
        Haptics.impactAsync("heavy")
        if (requestType === "revert") {
            // return dismissRequestAccessToHand()
        }
        // The Eye of Truth: "Your opponent must keep their hand revealed": nothing to ask.
        const shows = (board, re) => ["m1", "st"].some(row => ((this.state[board] || {})[row] || []).some(s => { const c = s && s.card ? s.card : s; return c && c.exists && !c.set && !c.negated && re.test(c.desc || "") }))
        if (clearWorldOn(this.state[this.state.thatBoard], this.state[this.state.thisBoard], "LIGHT") || shows(this.state.thisBoard, HAND_SHOWN) || shows(this.state.thatBoard, /Both players must keep their hands revealed/i)
            // Respect Play: whoever's turn it is.
            || (this.state.duel && this.state.duel.turnPlayer !== this.props.user.username && ["thisBoard", "thatBoard"].some(k => shows(this.state[k], /During their respective turns, each player must show their opponent their hand/i)))) return this.flipOpponentHand()
        requestAccessToHand({ hostUsername: this.state.hostedBy, board: this.state.thatBoard })
        // this[card].flip()
    }

    render() {
        this.popupBackgroundColorOpacity = this.popupBackgroundColor.interpolate({
            inputRange: [0, 150],
            outputRange: this.state.inDreamState ? ['rgba(11, 17, 30, 1)', 'rgba(11, 17, 30, 0)'] : ['rgba(11, 17, 30, 1)', 'rgba(11, 17, 30, 1)']
        })
        this.popupOpacity = this.popupBackgroundColor.interpolate({
            inputRange: [0, 150],
            outputRange: this.state.inDreamState ? [1, 0] : [1, 1]
        })
        const { thisBoard, thatBoard, boardsRetrieved, dragZones, mainDeck, extraDeck, mainDeckPopupVisible, extraDeckPopupVisible, coords, graveyardPopupVisible, dragBegin, banishedZonePopupVisible, overlayBackgroundColor, popupOverlayOpacity, requestAccessToOpponentGraveyardPopupVisible } = this.state
        const { hand: thisHand, graveyard: thisGraveyard, banishedZone: thisBanishedZone } = boardsRetrieved && this.state[thisBoard]
        const { hand: thatHand, graveyard: thatGraveyard, banishedZone: thatBanishedZone } = boardsRetrieved && this.state[thatBoard]
        const thatHandLength = boardsRetrieved && Array(thatHand.length).fill("")
        const draggableCardOnFieldProps = { onDragStart: this.startDrag, canDeclareAttack: this.canDeclareAttack, isOverOpponent: this.isOverOpponent, onAttackHover: this.setAttackHover, declareAttack: this.declareAttack, storedCards: this.props.storedCards, manageCardOnField: this.manageCardOnField, raiseSelectedZone: this.raiseSelectedZone, lowerSelectedZone: this.lowerSelectedZone, clearZoneBackgrounds: this.clearZoneBackgrounds, highlightClosestZone: this.highlightClosestZone, coords: coords, toggleHandZone: this.toggleHandZone, examineCard: this.examineCard, dismissExaminePopup: () => this.setState({ examinePopupVisible: false }), flipCardPosition: this.flipCardPosition }
        const HALFWIDTH = Dimensions.get("window").width / 2
        const myBoard = boardsRetrieved ? this.state[thisBoard] : null
        const front = this.frontWindow()
        const minimized = this.promptMinimized()
        const drawOffer = this.drawOfferForMe()
        // Shown when nothing else is asking, or open.
        const drawAsked = drawOffer && this.state.drawPutOff !== drawOffer.at && !front && !this.state.promptsQueued && !this.otherWindowOpen() && !this.responseWanted() && !this.state.battle && !this.state.lifePointsCalculator
        const token = { "user": this.props.user.username, "id": "token", "desc": "This card can be used as any Token.", "card_images": [{ "image_url": boardTokenPicture(myBoard, TOKEN_IMAGE), "image_url_small": boardTokenPicture(myBoard, TOKEN_IMAGE, "small") }] }

        return (
            <SideMenu openMenuOffset={HALFWIDTH} menu={<CustomSideMenu screen={"DuelingRoomPage"} navigation={this.props.navigation} leaveDuel={this.leaveDuel} pauseDuel={this.duelGoing() ? this.pauseDuel : null} />}>
                <View style={{ flex: 1, backgroundColor: palette.base }} ref={v => { this.rootView = v }} onLayout={this.measureRoot} collapsable={false}>
                    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 45, backgroundColor: "#FF0000", opacity: this.damageFlash }} />
                    {this.state.notice ? <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: "absolute", top: "27%", alignSelf: "center", zIndex: 50, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 4, borderWidth: 1, borderColor: colors.accent, backgroundColor: "rgba(4, 8, 20, 0.92)" }}>
                        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" }}>{this.state.notice}</Text>
                    </View> : null}
                    {this.state.attackHover && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: Dimensions.get("window").height * 12 / 32, zIndex: 44, backgroundColor: "rgba(255,180,0,0.16)", borderWidth: 1.5, borderColor: palette.amber, justifyContent: "center", alignItems: "center" }}>
                        <Text style={{ color: "#FFF", fontSize: 26, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 6 }}>Drop to attack</Text>
                    </View>}
                    {boardsRetrieved && !this.state.promptsQueued && front === "response" && (() => {
                        const { pending, attacker, target, defenderName } = this.pendingAttackCards()
                        if (!pending) return null
                        const mine = pending.by === this.props.user.username
                        if (minimized && (mine ? pending.status === "damageStep" : pending.status !== "responding")) return null
                        if (mine && pending.status === "damageStep") return <DamageStepDialog key={`DamageStepDialog${this.state.responseKey || 0}`}
                            attacker={attacker || { name: pending.attackerName, atk: pending.attackerAtk }}
                            target={target}
                            defenderName={defenderName}
                            context={{ attackerBoard: this.state[pending.by === this.state.host ? "hostBoard" : "guestBoard"], defenderBoard: this.state[pending.by === this.state.host ? "guestBoard" : "hostBoard"], turn: this.state.duel && this.state.duel.turn }}
                            modifiers={pending.modifiers}
                            options={findBattleTricks(this.roomNow(), "attacker")}
                            busy={this.state.answeringAttack}
                            onUse={this.useTrick}
                            onMinimize={this.minimizePrompt}
                            onDamage={() => this.answerAttack("damage")} />
                        return <AttackResponse key={`AttackResponse${this.state.responseKey || 0}`}
                            pending={pending}
                            role={pending.by === this.props.user.username ? "attacker" : "defender"}
                            attacker={attacker || { name: pending.attackerName, atk: pending.attackerAtk }}
                            target={target}
                            defenderName={defenderName}
                            context={pending ? { attackerBoard: this.state[pending.by === this.state.host ? "hostBoard" : "guestBoard"], defenderBoard: this.state[pending.by === this.state.host ? "guestBoard" : "hostBoard"], turn: this.state.duel && this.state.duel.turn } : null}
                            busy={this.state.answeringAttack}
                            options={mine ? [] : [...findResponses({ board: this.state[this.state.thisBoard], duel: this.state.duel, pending, me: this.props.user.username }).filter(o => !lockedOut(this.roomNow(), o.card)).filter(o => !findBattleTricks(this.roomNow(), "defender").some(t => sameCopy(t.card, o.card) && t.from === o.from)), ...findBattleTricks(this.roomNow(), "defender")]}
                            onUse={option => (option.trick ? this.useTrick(option) : this.useResponse(option))}
                            onMinimize={this.minimizePrompt}
                            onAnswer={this.answerAttack} />
                    })()}
                    {!this.state.promptsQueued && front === "response" && (() => {
                        const pending = this.state.duel && !this.state.duel.result && this.state.duel.pendingActivation
                        if (!pending) return null
                        const mine = pending.by === this.props.user.username
                        if (minimized && !mine) return null
                        return <ActivationResponse key={`ActivationResponse${this.state.responseKey || 0}`}
                            pending={pending}
                            card={this.cardById(pending.id)}
                            role={mine ? "activator" : "responder"}
                            me={this.props.user.username}
                            otherName={pending.by === this.state.host ? this.state.opponent : this.state.host}
                            busy={this.state.answeringActivation}
                            options={mine ? [] : findActivationResponses({ board: this.state[this.state.thisBoard], duel: this.state.duel, pending, room: this.roomNow() })}
                            onUse={this.useActivationResponse}
                            onMinimize={this.minimizePrompt}
                            onPass={this.passActivation} />
                    })()}
                    <ChoiceDialog pick={minimized ? null : this.state.choicePick} onAnswer={this.endChoice} onMinimize={this.minimizePrompt} />
                    <ChoiceDialog pick={drawAsked ? { title: "Draw Offer", message: `${drawOffer.by} offers you a draw. If you accept, ${this.state.match ? "this duel of the Match" : "the duel"} ends with no winner.`, answers: ["Accept the Draw", "Decline"], cancel: false } : null}
                        onAnswer={i => this.requestDraw(i === 0 ? "accept" : "decline")} onMinimize={this.putOffDraw} />
                    <CardReveal reveal={front === "reveal" ? this.state.reveal : null} card={this.state.reveal ? this.cardById(this.state.reveal.id) : null} onClose={() => this.setState({ reveal: null })} />
                    <SearchedCards searched={front === "searched" ? this.state.searched : null} cardById={this.cardById} onClose={() => this.setState({ searched: null })} />
                    {!this.state.promptsQueued && front === "response" && (() => {
                        const pending = this.state.duel && !this.state.duel.result && this.state.duel.pendingSummon
                        if (!pending) return null
                        const me = this.props.user.username
                        const mine = pending.by === me
                        const other = pending.by === this.state.host ? this.state.opponent : this.state.host
                        if (minimized && !mine) return null
                        return <SummonResponse key={`SummonResponse${this.state.responseKey || 0}`}
                            pending={pending}
                            role={mine ? "summoner" : "responder"}
                            summonerName={pending.by}
                            responderName={other}
                            busy={this.state.answeringSummon}
                            options={mine ? [] : findSummonResponses({ board: this.state[this.state.thisBoard], duel: this.state.duel, pending, room: this.roomNow() })}
                            onUse={this.useSummonResponse}
                            onMinimize={this.minimizePrompt}
                            onPass={this.passSummon} />
                    })()}
                    {boardsRetrieved && <EquipDialog
                        card={this.state.equipPick && this.state.equipPick.card}
                        myBoard={this.state[thisBoard]}
                        theirBoard={this.state[thatBoard]}
                        opponentName={(this.state.opponentData && this.state.opponentData.username) || "Your opponent"}
                        canPick={(side, index) => {
                            if (!this.state.equipPick) return true
                            const row = this.state[side === "mine" ? thisBoard : thatBoard].m1, m = row[index]
                            // Sword of the Soul-Eater Tributes your other Normal Monsters: not a Token.
                            if (this.state.equipPick.card.name === "Sword of the Soul-Eater" && m.isToken) return false
                            return canEquip(this.state.equipPick.card, m, { sameSide: side === "mine", alone: row.filter(c => c && c.exists).length === 1 })
                        }}
                        onEquip={this.finishEquip}
                        onCancel={() => this.setState({ equipPick: null })} />}
                    {boardsRetrieved && this.state.namePick && <NamePickDialog
                        title={this.state.namePick.title}
                        question={this.state.namePick.question}
                        names={this.state.namePick.names}
                        search={this.state.namePick.search}
                        onDone={name => this.endNamePick(name)}
                        onCancel={() => this.endNamePick(null)} />}
                    {boardsRetrieved && this.state.actionPick && <ActionPickDialog
                        title={this.state.actionPick.title}
                        question={this.state.actionPick.question}
                        options={this.state.actionPick.options}
                        n={this.state.actionPick.n}
                        upTo={this.state.actionPick.upTo}
                        opponentName={(this.state.opponentData && this.state.opponentData.username) || "Your opponent"}
                        onDone={this.finishPick}
                        onCancel={() => this.finishPick(null)} />}
                    {boardsRetrieved && this.state.boostPick && <EquipDialog
                        card={this.state.boostPick.card}
                        title={this.state.boostPick.card.name}
                        question={`Which monster? It ${describeBoost(this.state.boostPick.boost)}.`}
                        canPick={(side, index) => canBoost(this.roomNow(), thisBoard, this.state.boostPick.boost, side === "mine" ? thisBoard : thatBoard, index, this.state.boostPick.card)}
                        myBoard={this.state[thisBoard]}
                        theirBoard={this.state[thatBoard]}
                        opponentName={(this.state.opponentData && this.state.opponentData.username) || "Your opponent"}
                        onEquip={this.finishBoostPick}
                        onCancel={() => this.setState({ boostPick: null })} />}
                    {boardsRetrieved && <BattleDialog
                        attacker={this.state.battle ? this.statCard(thisBoard, this.state.battle.attackerIndex) : null}
                        alreadyAttacked={!!(this.state.battle && !this.state.battle.replay && this.state.duel && (this.state.duel.attacks || []).filter(i => i === this.state.battle.attackerIndex).length >= attacksAllowed(this.state[this.state.thisBoard].m1[this.state.battle.attackerIndex], { turn: this.state.duel.turn }))}
                        opponentBoard={this.state.battle ? this.withStats(thatBoard) : this.state[thatBoard]}
                        opponentName={(this.state.opponentData && this.state.opponentData.username) || "Your opponent"}
                        problemsFor={this.attackProblemsFor}
                        context={{ attackerBoard: this.state[thisBoard], defenderBoard: this.state[thatBoard], turn: this.state.duel && this.state.duel.turn }}
                        attacksDirectly={!!(this.state.battle && attacksDirectly(this.statCard(thisBoard, this.state.battle.attackerIndex), { own: this.state[thisBoard], other: this.state[thatBoard], turn: this.state.duel && this.state.duel.turn }))}
                        onAttack={this.attack}
                        onCancel={() => this.setState({ battle: null })} />}
                    {boardsRetrieved && <LifePointsCalculator
                        visible={!!this.state.lifePointsCalculator}
                        initialTarget={this.state.lifePointsCalculator}
                        players={{
                            me: { name: this.props.user.username, imageURL: this.props.user.imageURL, rank: this.state.ranks[this.props.user.username], lifePoints: this.state[thisBoard].lifePoints },
                            them: { name: (this.state.opponentData && this.state.opponentData.username) || "Opponent", imageURL: this.state.opponentData && this.state.opponentData.imageURL, rank: this.state.opponentData && this.state.ranks[this.state.opponentData.username], lifePoints: this.state[thatBoard].lifePoints },
                        }}
                        onApply={this.applyLifePoints}
                        onClose={() => this.setState({ lifePointsCalculator: null })} />}
                    {this.state.sideDeckVisible && this.state.duel && this.state.duel.result ? <SideDeckDialog host={this.state.hostedBy || this.hostedBy} username={this.props.user.username} onClose={() => this.setState({ sideDeckVisible: false })} /> : null}
                    {this.state.opponent ? <DuelStatus duel={this.state.duel} me={this.props.user.username} busy={this.state.advancingPhase || !!(this.state.duel && this.state.duel.pendingAttack)} onNextPhase={this.nextPhase} onNudge={this.canNudge() ? this.nudge : null} onDraw={this.requestDraw} onShowDraw={drawOffer && !drawAsked ? () => this.requestDraw("answer") : null} onShowQuestion={minimized && this.state.choicePick ? this.restorePrompt : this.promptStuck() ? () => this.reshowPrompt && this.reshowPrompt() : null} onShowResponse={minimized && !this.state.choicePick ? this.restorePrompt : this.responseForMe() && !this.state.promptsQueued ? this.reopenResponse : null} onReplay={() => this.setState({ replayVisible: true })} onSurrender={this.surrender} onUnstick={this.unstick} stuck={() => !!this.stuckNow()} onLeave={this.leaveDuel} match={this.state.match} hosting={this.state.host === this.props.user.username} rematch={this.state.rematch || []} onRematch={this.requestRematch} onSideDeck={this.state.sideCount ? () => this.setState({ sideDeckVisible: true }) : null} alwaysAsk={!!this.state.alwaysAsk} onAlwaysAsk={this.setAlwaysAsk} rival={this.state.host === this.props.user.username ? this.state.opponent : this.state.host} /> : null}
                    <Animated.View ref={v => this.waitingForOpponentView = v} style={{ backgroundColor: palette.baseDeep, opacity: this.waitingForOpponentViewOpacity, position: 'absolute', left: 0, top: 0, right: 0, height: Dimensions.get("window").height * 12 / 32, zIndex: 20, justifyContent: "center", alignItems: "center" }}>
                        {!this.state.inviteDeclined && <ActivityIndicator color={colors.accent} size={"large"} />}
                        {this.state.host === this.props.user.username && this.state.invited && !this.state.opponent ? (
                            this.state.inviteDeclined ?
                                <Text style={{ color: colors.text, fontSize: 22, textAlign: "center", paddingHorizontal: 20 }}>{this.state.invited} declined your invite</Text> :
                                <Text style={{ color: colors.text, fontSize: 22, textAlign: "center", paddingHorizontal: 20 }}>Waiting for {this.state.invited} to join...</Text>
                        ) : <Text style={{ color: colors.text, fontSize: 30 }}>Waiting for opponent...</Text>}
                        {this.state.host === this.props.user.username && !this.state.opponent && (
                            <BotLevels onPick={this.inviteBot} starting={this.state.invitingBot} joining={this.state.botInvited} />
                        )}
                    </Animated.View>
                    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: 0, zIndex: -3 }}>
                        <MazeBackdrop tiles />
                    </View>
                    <FlatList
                        data={thatHand}
                        renderItem={({ index, item }) => {
                            return (
                                // Golden Ladybug: face-up until the end of the turn it was revealed.
                                item && item.revealedTurn != null && this.state.duel && item.revealedTurn === this.state.duel.turn ? <View style={{ width: 100, height: 200 }} accessible accessibilityLabel={`${item.name}, revealed in your opponent's hand`}><FadeScaleImage source={{ uri: item.card_images[0].image_url_small }} resizeMode={"contain"} style={{ width: 100, height: 200 }} /></View> :
                                <CardFlip style={{ width: 100, height: 200 }} ref={(card) => this[`opponentHand${index}`] = card} onFlip={(idx) => console.log("what we have to work with", idx)} >
                                    <TouchableOpacity style={{ width: 100, height: 200 }} onLongPress={() => this.handleCardFlip(`request`)}><FadeScaleImage source={require("../assets/default_card.png")} resizeMode={"contain"} style={{ width: 100, height: 200 }} /></TouchableOpacity>
                                    <TouchableOpacity style={{ width: 100, height: 200 }} onLongPress={() => this.handleCardFlip(`request`)}><FadeScaleImage source={{ uri: item.card_images[0].image_url_small }} resizeMode={"contain"} style={{ width: 100, height: 200 }} /></TouchableOpacity>
                                </CardFlip>)
                        }}
                        keyExtractor={(item, index) => index.toString()}
                        horizontal={true}
                        scrollEnabled={true}
                        style={{ position: "absolute", top: -90, left: 0, right: 0, zIndex: 5, transform: [{ rotate: '180deg' }] }} />
                    <View style={{ flex: 12 / 32, flexDirection: 'row', flexWrap: 'wrap', justifyContent: "center", alignItems: "flex-start", transform: [{ rotate: '180deg' }] }}>
                        <DraggableOpponentBoard windowKey={this.state.windowKey} statsAt={(i) => this.statsAt(thatBoard, i)} turn={this.state.duel && this.state.duel.turn} restrictionContext={{ own: this.state[thatBoard], other: this.state[thisBoard] }} highlightCard={this.highlightCard} examineCard={this.examineCard} boardsRetrieved={boardsRetrieved} thatBanishedZone={thatBanishedZone} thatBoard={this.state[thatBoard]} thatGraveyard={thatGraveyard} onDeckTop={() => this.showDeckTop(thatBoard)} showOpponentPile={this.showOpponentPile} />
                    </View>
                    {/* Your board sits at the bottom, its Spell & Trap row right above your hand. */}
                    <View style={{ flex: 20 / 32, flexDirection: 'row', flexWrap: 'wrap', justifyContent: "center", alignItems: "flex-end", alignContent: "flex-end" }}>
                        {[1, 2, 3, 4, 5, 6].map(cardIndex => (
                            <View key={cardIndex} style={{ ...styles.viewStyles, borderColor: "transparent" }}>
                            </View>
                        ))}
                        <View ref={view => this.userInfoView = view} style={{ position: "absolute", top: boardLayout().lifePointsTop - boardLayout().opponentBottom, left: LP_GAP, width: LP_WIDTH, zIndex: 50 }}>
                            {/* Both players' LP appear once there's someone to duel. */}
                            {!!this.state.opponent && boardsRetrieved && <LifePointsCounter name={this.props.user.username} badge={this.props.user.badge} imageURL={this.props.user.imageURL} rank={this.state.ranks[this.props.user.username]} hand={thisHand.length} active={!!(this.state.duel && !this.state.duel.result && this.state.duel.turnPlayer === this.props.user.username)}
                                lifePoints={this.state[thisBoard].lifePoints} soundEnabled={!!(this.props.preferences && this.props.preferences.soundEffectsEnabled)} onDamage={this.flashDamage} onPress={() => this.openLifePoints("me")} />}
                        </View>
                        <View style={{ position: "absolute", top: boardLayout().lifePointsTop - boardLayout().opponentBottom, right: LP_GAP, width: LP_WIDTH, zIndex: 50 }}>
                            {this.state.opponentData && boardsRetrieved && <LifePointsCounter name={this.state.opponentData.username} badge={this.state.opponentData.badge} imageURL={this.state.opponentData.imageURL} rank={this.state.ranks[this.state.opponentData.username]} pictureAbove hand={thatHand.length} active={!!(this.state.duel && !this.state.duel.result && this.state.duel.turnPlayer === this.state.opponentData.username)}
                                lifePoints={this.state[thatBoard].lifePoints} soundEnabled={!!(this.props.preferences && this.props.preferences.soundEffectsEnabled)} onPress={() => this.openLifePoints("them")} />}
                        </View>
                        <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} onPress={this.toggleBanishedZonePopup} onLongPress={this.handleBanishedZoneLongPress} disabled={!this.myBoard() || this.myBoard().banishedZone.length === 0}>
                            {boardsRetrieved === true && thisBanishedZone.length > 0 && <FadeScaleImage storedCards={this.props.storedCards} source={{ uri: thisBanishedZone[thisBanishedZone.length - 1].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', flex: 1, borderRadius: 10 }} onLayout={this.storeZoneLocations} ref={view => { this[`_banishedZone0`] = view; }}>
                                <ZoneFrame open={!!dragZones && dragZones.has("banishedZone0")} pile label="BAN" count={boardsRetrieved === true ? thisBanishedZone.length : 0} />
                            </View>
                        </TouchableOpacity>
                        <View style={styles.viewStyles} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_st6`] = view; }}>
                            <ZoneFrame open={!!dragZones && dragZones.has("st6")} active={boardsRetrieved === true && this.state[thisBoard].st[6].highlighted} label="FIELD" />
                            {boardsRetrieved === true && this.state[thisBoard].st[6].exists && <DraggableCardOnField  {...draggableCardOnFieldProps} zoneLocation={["st", 6]} item={this.state[thisBoard].st[6]} />}
                        </View>
                        {[1, 2, 3, 4, 5].map(cardIndex => (
                            <View key={cardIndex} style={styles.viewStyles} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_m1${cardIndex}`] = view }}>
                            <ZoneFrame open={!!dragZones && dragZones.has(`m1${cardIndex}`)} active={boardsRetrieved === true && this.state[thisBoard].m1[cardIndex].highlighted} />
                                {boardsRetrieved === true && <BlockedZone slot={this.state[thisBoard].m1[cardIndex]} />}
                                {boardsRetrieved === true && this.state[thisBoard].m1[cardIndex].exists && <DraggableCardOnField  {...draggableCardOnFieldProps} zoneLocation={["m1", cardIndex]} item={this.state[thisBoard].m1[cardIndex]} />}
                            {boardsRetrieved === true && <StatBadge stats={this.statsAt(thisBoard, cardIndex)} />}
                            {boardsRetrieved === true && <RestrictionTag card={this.state[thisBoard].m1[cardIndex]} turn={this.state.duel && this.state.duel.turn} context={{ own: this.state[thisBoard], other: this.state[thatBoard] }} />}
                            </View>))}
                        <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} onPress={this.toggleGraveyardPopup} onLongPress={this.handleGraveyardLongPress} disabled={!this.myBoard() || this.myBoard().graveyard.length === 0}>
                            {boardsRetrieved === true && thisGraveyard.length > 0 && <FadeScaleImage storedCards={this.props.storedCards} source={{ uri: thisGraveyard[thisGraveyard.length - 1].card_images[0].image_url_small }} resizeMode={"contain"} style={cardOnTile()} />}
                            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', flex: 1, borderRadius: 10 }} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_graveyard0`] = view; }}>
                                <ZoneFrame open={!!dragZones && dragZones.has("graveyard0")} pile label="GY" count={boardsRetrieved === true ? thisGraveyard.length : 0} />
                            </View>
                        </TouchableOpacity>
                        <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} onPress={this.toggleExtraDeckPopup} onLongPress={this.handleExtraDeckLongPress} disabled={!this.myBoard() || this.state.extraDeck.length === 0}>
                            {boardsRetrieved && extraDeck.length > 0 &&
                                <FadeScaleImage source={require("../assets/default_card.png")} resizeMode={"contain"} style={cardOnTile()} />}
                            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', flex: 1, borderRadius: 10 }} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_extraDeck0`] = view; }}>
                                <ZoneFrame open={!!dragZones && dragZones.has("extraDeck0")} pile label="EXTRA" count={boardsRetrieved ? extraDeck.length : 0} />
                            </View>
                        </TouchableOpacity>
                        {[1, 2, 3, 4, 5].map(cardIndex => (<View key={cardIndex} style={styles.viewStyles} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_st${cardIndex}`] = view; }}>
                            <ZoneFrame open={!!dragZones && dragZones.has(`st${cardIndex}`)} active={boardsRetrieved === true && this.state[thisBoard].st[cardIndex].highlighted} />
                            {boardsRetrieved && <BlockedZone slot={this.state[thisBoard].st[cardIndex]} />}
                            {boardsRetrieved && this.state[thisBoard].st[cardIndex].exists && <DraggableCardOnField {...draggableCardOnFieldProps} storedCards={this.props.storedCards} zoneLocation={["st", cardIndex]} item={this.state[thisBoard].st[cardIndex]} />}
                            {boardsRetrieved === true && <RestrictionTag card={this.state[thisBoard].st[cardIndex]} turn={this.state.duel && this.state.duel.turn} context={{ own: this.state[thisBoard], other: this.state[thatBoard] }} />}
                        </View>))}
                        <TouchableOpacity style={{ ...styles.viewStyles, borderWidth: 0 }} onPress={this.presentDeckOptions} onLongPress={this.handleDeckLongPress} disabled={!this.myBoard() || this.state.mainDeck.length === 0}>
                            {boardsRetrieved && mainDeck.length > 0 &&
                                <FadeScaleImage storedCards={this.props.storedCards} source={deckTopImage(this.state[thisBoard]) || require("../assets/default_card.png")} resizeMode={"contain"} style={cardOnTile()} />}
                            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center', flex: 1, borderRadius: 10 }} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_mainDeck0`] = view; }}>
                                <ZoneFrame open={!!dragZones && dragZones.has("mainDeck0")} pile label="DECK" count={boardsRetrieved ? mainDeck.length : 0} />
                            </View>
                        </TouchableOpacity>
                        <View style={{ height: HAND_SPACE, width: "100%", justifyContent: "center", alignItems: "center", zIndex: -10, backgroundColor: "transparent" }}>
                            {dragBegin && <View pointerEvents="none" style={{ position: "absolute", top: 4, left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderColor: palette.cyan, backgroundColor: "rgba(0, 243, 255, 0.08)", alignItems: "center", justifyContent: "center" }}>
                                <Text style={terminalText.phase}>Return to Hand</Text>
                            </View>}
                        </View>
                    </View>
                    {this.state.xyzSummon && !this.state.xyzSummon.asking && this.renderXyzSummon()}
                    {this.state.tributeSummon && this.renderTributeSummon()}
                    {this.state.synchroSummon && !this.state.synchroSummon.asking && this.renderSynchroSummon()}
                    {this.state.ritualSummon && !this.state.ritualSummon.asking && this.renderRitualSummon()}
                    {this.state.handDiscard && this.renderHandDiscard()}
                    {this.state.opponentPile && this.state.opponent ? (
                        <PileDialog key={this.state.opponentPile} title={`${this.state.host === this.props.user.username ? this.state.opponent : this.state.host}'s ${this.state.opponentPile === "graveyard" ? "Graveyard" : "Banished Cards"}`}
                            cards={this.state.opponentPile === "graveyard" ? thatGraveyard : thatBanishedZone} storedCards={this.props.storedCards}
                            onAsk={this.state.opponentPile === "graveyard" ? this.requestAccessToOpponentGraveyard : undefined} onClose={() => this.setState({ opponentPile: null })} />
                    ) : null}
                    {this.state.replayVisible && this.state.opponent ? (
                        <ReplayDialog host={this.state.hostedBy || this.hostedBy} me={this.props.user.username} opponent={this.state.host === this.props.user.username ? this.state.opponent : this.state.host}
                            myBoard={this.state.thisBoard} onClose={() => this.setState({ replayVisible: false })} />
                    ) : null}
                    <Animated.View style={{ position: "absolute", bottom: -30, left: 0, right: 0, height: this.state.handZoneHeight, zIndex: 0, opacity: this.state.opacity }}>
                        <RNFlatList
                            data={thisHand}
                            ref={list => { this["hand"] = list; }}
                            scrollEnabled={!dragBegin}
                            renderItem={({ item }) => <DraggableCardInHand onDragStart={this.startDrag} storedCards={this.props.storedCards} item={item} toggleHandZone={this.toggleHandZone} beginCardDrag={this.beginCardDrag} moveDraggedCard={this.moveDraggedCard} endCardDrag={this.endCardDrag} coords={this.state.coords} dragBegin={dragBegin} presentHandOptions={this.presentHandOptions} examineCard={this.examineCard} dismissExaminePopup={() => this.setState({ examinePopupVisible: false })} highlightClosestZone={this.highlightClosestZone} clearZoneBackgrounds={this.clearZoneBackgrounds} />}
                            keyExtractor={(item, index) => index.toString()}
                            horizontal={true}
                            style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: this.state.handZoneHeight, zIndex: 2 }}
                        />
                        <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 150, zIndex: 1, width: "100%" }} onLayout={this.storeZoneLocations} collapsable={false} ref={view => { this[`_cancel0`] = view; }}>
                        </View>
                    </Animated.View>
                    <Dialog
                        visible={extraDeckPopupVisible}
                        children={[]}
                        onTouchOutside={this.toggleExtraDeckPopup}
                        onDismiss={this.endDreamState}
                        dialogAnimation={new SlideAnimation({
                            slideFrom: 'top',
                            useNativeDriver: true
                        })}
                        rounded={false}
                        overlayBackgroundColor={this.state.overlayBackgroundColor}
                        overlayOpacity={this.state.popupOverlayOpacity}
                        top={0}
                        bottom={Dimensions.get("window").height * 0.10}
                        width={1.0}
                        height={0.9}
                        dialogStyle={{ backgroundColor: "transparent", width: Dimensions.get("window").width, height: this.state.inDreamState ? Dimensions.get("window").height : Dimensions.get("window").height * 0.50 + TOP_INSET, position: "absolute", top: 0 }}
                    >
                        <DialogContent style={{ width: Dimensions.get("window").width, flexDirection: "row", justifyContent: "center", alignItems: "center", backgroundColor: "transparent", height: Dimensions.get("window").height * 0.50 + TOP_INSET, zIndex: 31 }}>
                            <View style={{ position: "absolute", left: 0, right: 0, top: 0, zIndex: 32, backgroundColor: "transparent", height: Dimensions.get("window").height, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center" }} >
                                {this.renderPileGrid([token, ...extraDeck], "ExtraDeckView", ({ item, size }) => <DraggableCardInPopup refuseMove={this.reviewing} onDragStart={this.startDrag} size={size} storedCards={this.props.storedCards} location={"ExtraDeckView"} inDreamState={this.state.inDreamState} toggleExtraDeckPopup={this.toggleExtraDeckPopup} dispelInfiniteTsukuyomi={this.dispelInfiniteTsukuyomi} createInfiniteTsukuyomi={this.createInfiniteTsukuyomi} manageCardInPopup={this.manageCardInPopup} clearPopupZoneBackgrounds={this.clearPopupZoneBackgrounds} popupZoneCoords={this.state.popupZoneCoords} item={item} toggleHandZone={this.toggleHandZone} coords={this.state.coords} dragBegin={dragBegin} presentHandOptions={this.presentHandOptions} examineCard={this.examineCard} dismissExaminePopup={() => this.setState({ examinePopupVisible: false })} highlightClosestZone={this.highlightClosestZone} clearZoneBackgrounds={this.clearZoneBackgrounds} />)}
                            </View>
                            <Animated.View style={{ height: Dimensions.get("window").height * 0.50 + TOP_INSET, paddingTop: TOP_INSET, width: Dimensions.get("window").width, flexDirection: "column", justifyContent: "center", alignItems: "center", backgroundColor: this.popupBackgroundColorOpacity, borderColor: this.state.inDreamState ? "transparent" : palette.cyan, borderBottomWidth: 1, opacity: this.popupOpacity }}>
                                <View style={{ height: Dimensions.get("window").height * 0.50, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center", borderColor: "transparent", borderWidth: 1, borderBottomRightRadius: 20, borderBottomLeftRadius: 20 }}>
                                </View>
                            </Animated.View>
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        containerStyle={{ justifyContent: "flex-end" }}
                        dialogStyle={{ backgroundColor: "transparent" }}
                        rounded={false}
                        visible={this.state.examinePopupVisible}
                        onTouchOutside={this.closeCardDetail}
                        dialogAnimation={new SlideAnimation({ slideFrom: "bottom", useNativeDriver: true })}
                        width={Dimensions.get("window").width}
                    >
                        {this.state.examinedCard && <CardDetail
                            key={this.state.examinedCard.uid || this.state.examinedCard.id}
                            card={this.state.examinedCard}
                            {...this.examinedPlace()}
                            restrictions={this.examinedRestrictions()}
                            actions={(this.state.examineActions || []).map(a => ({ label: a.label, primary: a.primary, onPress: () => this.runCardAction(a) }))}
                            smallImage={m => this.props.storedCards[m.id] || m.card_images[0].image_url_small}
                            onClose={this.closeCardDetail}
                        />}
                    </Dialog>
                    <Dialog
                        visible={graveyardPopupVisible}
                        rounded={false}
                        children={[]}
                        onTouchOutside={this.toggleGraveyardPopup}
                        onDismiss={this.endDreamState}
                        dialogAnimation={new SlideAnimation({
                            slideFrom: 'top',
                            useNativeDriver: true
                        })}
                        overlayBackgroundColor={this.state.overlayBackgroundColor}
                        overlayOpacity={this.state.popupOverlayOpacity}

                        top={0}
                        bottom={Dimensions.get("window").height * 0.10}
                        width={1.0}
                        height={0.9}
                        dialogStyle={{ backgroundColor: "transparent", width: Dimensions.get("window").width, height: this.state.inDreamState ? Dimensions.get("window").height : Dimensions.get("window").height * 0.50 + TOP_INSET, position: "absolute", top: 0 }}
                    >
                        <DialogContent style={{ width: Dimensions.get("window").width, flexDirection: "row", justifyContent: "center", alignItems: "center", backgroundColor: "transparent", height: Dimensions.get("window").height * 0.50 + TOP_INSET, zIndex: 31 }}>
                            <View style={{ position: "absolute", left: 0, right: 0, top: 0, zIndex: 32, backgroundColor: "transparent", height: Dimensions.get("window").height, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center" }} >
                                {this.renderPileGrid((boardsRetrieved && this.state[thisBoard].requestingAccessToGraveyard.approved) ? thatGraveyard : thisGraveyard, "SendToGraveyard", ({ item, size }) => <DraggableCardInPopup refuseMove={this.reviewing} onDragStart={this.startDrag} size={size} storedCards={this.props.storedCards} location={"SendToGraveyard"} inDreamState={this.state.inDreamState} toggleGraveyardPopup={this.toggleGraveyardPopup} dispelInfiniteTsukuyomi={this.dispelInfiniteTsukuyomi} createInfiniteTsukuyomi={this.createInfiniteTsukuyomi} manageCardInPopup={this.manageCardInPopup} clearPopupZoneBackgrounds={this.clearPopupZoneBackgrounds} popupZoneCoords={this.state.popupZoneCoords} item={item} toggleHandZone={this.toggleHandZone} coords={this.state.coords} dragBegin={dragBegin} presentHandOptions={this.presentHandOptions} examineCard={this.examineCard} dismissExaminePopup={() => this.setState({ examinePopupVisible: false })} highlightClosestZone={this.highlightClosestZone} clearZoneBackgrounds={this.clearZoneBackgrounds} />)}
                            </View>
                            <View style={{ height: Dimensions.get("window").height * 0.50 + TOP_INSET, paddingTop: TOP_INSET, width: Dimensions.get("window").width, flexDirection: "column", justifyContent: "center", alignItems: "center", backgroundColor: this.state.popupBackgroundColor, borderColor: this.state.inDreamState ? "transparent" : palette.cyan, borderBottomWidth: 1, opacity: this.state.popupOpacity }}>
                                <View style={{ height: Dimensions.get("window").height * 0.30, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "transparent", borderBottomLeftRadius: 20, borderBottomRightRadius: 20 }}>

                                </View>


                            </View>
                        </DialogContent>
                    </Dialog>



                    <Dialog
                        visible={(boardsRetrieved && this.state[thisBoard].requestingAccessToGraveyard.approved)}
                        rounded={false}
                        children={[]}
                        onTouchOutside={this.toggleGraveyardPopup}
                        onDismiss={this.endDreamState}
                        dialogAnimation={new SlideAnimation({
                            slideFrom: 'top',
                            useNativeDriver: true
                        })}
                        overlayBackgroundColor={this.state.overlayBackgroundColor}
                        overlayOpacity={this.state.popupOverlayOpacity}

                        top={0}
                        bottom={Dimensions.get("window").height * 0.10}
                        width={1.0}
                        height={0.9}
                        dialogStyle={{ backgroundColor: "transparent", width: Dimensions.get("window").width, height: this.state.inDreamState ? Dimensions.get("window").height : Dimensions.get("window").height * 0.50 + TOP_INSET, position: "absolute", top: 0 }}
                    >
                        <DialogContent style={{ width: Dimensions.get("window").width, flexDirection: "row", justifyContent: "center", alignItems: "center", backgroundColor: "transparent", height: Dimensions.get("window").height * 0.50 + TOP_INSET, zIndex: 31 }}>
                            <View style={{ position: "absolute", left: 0, right: 0, top: 0, zIndex: 32, backgroundColor: "transparent", height: Dimensions.get("window").height, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center" }} >
                                {this.renderPileGrid((boardsRetrieved && this.state[thisBoard].requestingAccessToGraveyard.approved) && thatGraveyard, "SendToGraveyard", ({ item, size }) => <DraggableCardInPopup refuseMove={this.reviewing} onDragStart={this.startDrag} size={size} storedCards={this.props.storedCards} location={"SendToGraveyard"} inDreamState={this.state.inDreamState} toggleGraveyardPopup={this.toggleGraveyardPopup} dispelInfiniteTsukuyomi={this.dispelInfiniteTsukuyomi} createInfiniteTsukuyomi={this.createInfiniteTsukuyomi} manageCardInPopup={this.manageCardInPopup} clearPopupZoneBackgrounds={this.clearPopupZoneBackgrounds} popupZoneCoords={this.state.popupZoneCoords} item={item} toggleHandZone={this.toggleHandZone} coords={this.state.coords} dragBegin={dragBegin} presentHandOptions={this.presentHandOptions} examineCard={this.examineCard} dismissExaminePopup={() => this.setState({ examinePopupVisible: false })} highlightClosestZone={this.highlightClosestZone} clearZoneBackgrounds={this.clearZoneBackgrounds} />)}
                            </View>
                            <View style={{ height: Dimensions.get("window").height * 0.50 + TOP_INSET, paddingTop: TOP_INSET, width: Dimensions.get("window").width, flexDirection: "column", justifyContent: "center", alignItems: "center", backgroundColor: this.state.popupBackgroundColor, borderColor: this.state.inDreamState ? "transparent" : palette.cyan, borderBottomWidth: 1, opacity: this.state.popupOpacity }}>
                                <View style={{ height: Dimensions.get("window").height * 0.40, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "transparent", borderBottomLeftRadius: 20, borderBottomRightRadius: 20 }}>

                                </View>


                            </View>
                        </DialogContent>
                    </Dialog>




                    <Dialog
                        visible={banishedZonePopupVisible}
                        children={[]}
                        onTouchOutside={this.toggleBanishedZonePopup}
                        onDismiss={this.endDreamState}
                        dialogAnimation={new SlideAnimation({
                            slideFrom: 'top',
                            useNativeDriver: true
                        })}
                        rounded={false}
                        overlayBackgroundColor={overlayBackgroundColor}
                        overlayOpacity={popupOverlayOpacity}

                        top={0}
                        bottom={Dimensions.get("window").height * 0.10}
                        width={1.0}
                        height={0.9}
                        dialogStyle={{ backgroundColor: "transparent", width: Dimensions.get("window").width, height: this.state.inDreamState ? Dimensions.get("window").height : Dimensions.get("window").height * 0.50 + TOP_INSET, position: "absolute", top: 0 }}
                    >
                        <DialogContent style={{ width: Dimensions.get("window").width, flexDirection: "row", justifyContent: "center", alignItems: "center", backgroundColor: "transparent", height: Dimensions.get("window").height * 0.50 + TOP_INSET, zIndex: 31 }}>
                            <View style={{ position: "absolute", left: 0, right: 0, top: 0, zIndex: 32, backgroundColor: "transparent", height: Dimensions.get("window").height, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center" }} >
                                {this.renderPileGrid(thisBanishedZone, "SendToBanishedZone", ({ item, size }) => <DraggableCardInPopup refuseMove={this.reviewing} onDragStart={this.startDrag} size={size} storedCards={this.props.storedCards} location={"SendToBanishedZone"} inDreamState={this.state.inDreamState} toggleBanishedZonePopup={this.toggleBanishedZonePopup} dispelInfiniteTsukuyomi={this.dispelInfiniteTsukuyomi} createInfiniteTsukuyomi={this.createInfiniteTsukuyomi} manageCardInPopup={this.manageCardInPopup} clearPopupZoneBackgrounds={this.clearPopupZoneBackgrounds} popupZoneCoords={this.state.popupZoneCoords} item={item} toggleHandZone={this.toggleHandZone} coords={this.state.coords} dragBegin={dragBegin} presentHandOptions={this.presentHandOptions} examineCard={this.examineCard} dismissExaminePopup={() => this.setState({ examinePopupVisible: false })} highlightClosestZone={this.highlightClosestZone} clearZoneBackgrounds={this.clearZoneBackgrounds} />)}
                            </View>
                            <View style={{ height: Dimensions.get("window").height * 0.50 + TOP_INSET, paddingTop: TOP_INSET, width: Dimensions.get("window").width, flexDirection: "column", justifyContent: "center", alignItems: "center", backgroundColor: this.state.popupBackgroundColor, borderColor: this.state.inDreamState ? "transparent" : palette.cyan, borderBottomWidth: 1, opacity: this.state.popupOpacity }}>
                                <View style={{ height: Dimensions.get("window").height * 0.30, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "transparent", borderBottomLeftRadius: 20, borderBottomRightRadius: 20 }}>
                                </View>
                            </View>
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        visible={mainDeckPopupVisible}
                        children={[]}
                        onTouchOutside={this.toggleMainDeckPopup}
                        onDismiss={this.endDreamState}
                        dialogAnimation={new SlideAnimation({
                            slideFrom: 'top',
                            useNativeDriver: true
                        })}
                        rounded={false}
                        overlayBackgroundColor={this.state.overlayBackgroundColor}
                        overlayOpacity={this.state.popupOverlayOpacity}

                        top={0}
                        bottom={Dimensions.get("window").height * 0.10}
                        width={1.0}
                        height={0.9}
                        dialogStyle={{ backgroundColor: "transparent", width: Dimensions.get("window").width, height: this.state.inDreamState ? Dimensions.get("window").height : Dimensions.get("window").height * 0.50 + TOP_INSET, position: "absolute", top: 0 }}
                    >
                        <DialogContent style={{ width: Dimensions.get("window").width, flexDirection: "row", justifyContent: "center", alignItems: "center", backgroundColor: "transparent", height: Dimensions.get("window").height * 0.50 + TOP_INSET, zIndex: 31 }}>
                            <View style={{ position: "absolute", left: 0, right: 0, top: 0, zIndex: 32, backgroundColor: "transparent", height: Dimensions.get("window").height, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center" }} >
                                {this.renderPileGrid(mainDeck, "MainDeckView", ({ item, size }) => <DraggableCardInPopup refuseMove={this.reviewing} onDragStart={this.startDrag} size={size} storedCards={this.props.storedCards} location={"MainDeckView"} inDreamState={this.state.inDreamState} toggleMainDeckPopup={this.toggleMainDeckPopup} dispelInfiniteTsukuyomi={this.dispelInfiniteTsukuyomi} createInfiniteTsukuyomi={this.createInfiniteTsukuyomi} manageCardInPopup={this.manageCardInPopup} clearPopupZoneBackgrounds={this.clearPopupZoneBackgrounds} popupZoneCoords={this.state.popupZoneCoords} item={item} toggleHandZone={this.toggleHandZone} coords={this.state.coords} dragBegin={dragBegin} presentHandOptions={this.presentHandOptions} examineCard={this.examineCard} dismissExaminePopup={() => this.setState({ examinePopupVisible: false })} highlightClosestZone={this.highlightClosestZone} clearZoneBackgrounds={this.clearZoneBackgrounds} />)}
                            </View>
                            <View style={{ height: Dimensions.get("window").height * 0.50 + TOP_INSET, paddingTop: TOP_INSET, width: Dimensions.get("window").width, flexDirection: "column", justifyContent: "center", alignItems: "center", backgroundColor: this.state.popupBackgroundColor, borderColor: this.state.inDreamState ? "transparent" : palette.cyan, borderBottomWidth: 1, opacity: this.state.popupOpacity }}>
                                <View style={{ height: Dimensions.get("window").height * 0.30, width: Dimensions.get("window").width, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "transparent", borderBottomLeftRadius: 20, borderBottomRightRadius: 20 }}>

                                </View>

                            </View>
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        visible={boardsRetrieved ? this.state[this.state.thisBoard].requestingAccessToGraveyard.popupVisible : false}
                        children={[]}
                        onTouchOutside={this.declineAccessToGraveyard}
                        dialogAnimation={new SlideAnimation({
                            slideFrom: 'top',
                            useNativeDriver: true
                        })}
                        // overlayOpacity={0}
                        dialogStyle={{ position: "absolute", width: "100%", height: "20%", top: TOP_INSET + 8, backgroundColor: "transparent" }}>
                        <DialogContent style={{ width: "100%", height: "100%", flexDirection: "row", justifyContent: "center", alignItems: "center", top: 0, backgroundColor: "transparent" }}>
                            <RequestAccessToOpponentGraveyardPopup dismissRequestAccessToGraveyard={this.declineAccessToGraveyard} approveAccessToGraveyard={this.approveAccessToGraveyard} opponent={this.state.opponent} host={this.state.host} user={this.props.user.username} />
                        </DialogContent>
                    </Dialog>
                    {this.state.draggedCard && (
                        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: DRAGGED_CARD_WIDTH, height: DRAGGED_CARD_HEIGHT, zIndex: 1000, elevation: 1000, transform: this.dragPosition.getTranslateTransform() }}>
                            <Image
                                source={{ uri: this.props.storedCards[this.state.draggedCard.id] || this.state.draggedCard.card_images[0].image_url_small }}
                                resizeMode={"contain"} style={{ width: DRAGGED_CARD_WIDTH, height: DRAGGED_CARD_HEIGHT }} />
                        </Animated.View>
                    )}
                </View>
            </SideMenu >
        )
    }
}

// viewStyles is a field zone, sized from the window each time it is drawn (see utils/screenSize).
const styles = {
    get viewStyles() { return zoneStyle() },
    ...StyleSheet.create({
    panelStyles: {
        flex: 1,
        backgroundColor: 'white',
        flexDirection: "column",
        justifyContent: "flex-start",
        alignItems: 'center',
        borderTopLeftRadius: 25,
        borderTopRightRadius: 25,
        padding: 20
    },
    container: {
        flex: 1,
        backgroundColor: palette.base,
        flexDirection: "column",
        justifyContent: "center",
    },
    })
};

const mapStateToProps = (state) => {
    const { user, cards, selectedDeck, preferences, storedCards } = state
    return { user, cards, selectedDeck, preferences, storedCards }
};
const mapDispatchToProps = dispatch => (
    bindActionCreators({
        createUser,
        updateSelectedDeck
    }, dispatch)
);

export default connect(mapStateToProps, mapDispatchToProps)(DraggableDuelingRoomPage);