import { limitOf } from '../server/shared/banlist'
import { firestore, auth, storage, FieldValue, serverNow, pushDuelInvite, openDuelRoom, joinableRooms } from "./client"
import { cardCount, isExtraDeckCard, moveCopy, SIDE_MAX } from "../server/shared/side-deck"


const updateLifePointsField = (val) => {

}
const clean = (obj) => {
    for (var propName in obj) {
        if (obj[propName] === null || obj[propName] === undefined) {
            delete obj[propName];
        }
    }
    return obj
}

const updateUserInfo = async (obj) => {
    obj = clean(obj)
    delete obj.password // never store passwords in Firestore

    await firestore.collection("users").doc(obj.username).set({ hasUpdates: true, hostedBy: "", hosting: false, decks: [], friends: [], friendRequests: [], duelInvites: [], ...obj }, { merge: true })
    var authUser = auth.currentUser;
    return authUser.updateProfile({
        displayName: obj.username,
        imageURL: obj.imageURL
    }).then(function () {
        return true
    }).catch(function (error) {
        return false
    });
}

const updateMainDeckInfo = async (obj) => {
    const { decks } = await retrieveDeckInfo(obj.username)
    if (decks && decks.includes(obj.deck)) {
        // //
        return false
    }
    // Wait for the deck itself, so it exists before it shows up in the list.
    await firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).set({
        "mainDeck": [], "extraDeck": []
    })
    return firestore.collection("users").doc(obj.username).update({
        "decks": FieldValue.arrayUnion(obj.deck)
    })
}
const deleteDeck = async (obj) => {
    const { decks } = await retrieveDeckInfo(obj.username)
    const refinedDecks = decks.filter(function (ele) {
        return ele != obj.deck;
    });
    // Wait for both, so the deck list reloads without the deleted deck.
    await firestore.collection("users").doc(obj.username).update({
        "decks": refinedDecks
    })
    await firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).delete()
}

// Changes a card's number of copies where it is, so it keeps its place in the deck.
// (Removing it and adding it back moved it to the end of its section.)
const setCopies = (obj, list, cards, card, quantity) => {
    const updated = cards.map(c => (c.id == card.id ? { ...c, quantity } : c))
    return firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).update({ [list]: updated })
}

// Puts the cards of one section (Monsters, Spells, Traps or the Extra Deck) in the order of
// ids. Only the places those cards already hold change, so the other sections stay as they are.
const reorderDeckCards = async ({ username, deck, list, ids }) => {
    const current = (await retrieveCardsFromDeck({ username, deck })) || {}
    const cards = current[list] || []
    const rank = new Map(ids.map((id, i) => [String(id), i]))
    const slots = []
    cards.forEach((c, i) => { if (rank.has(String(c.id))) slots.push(i) })
    const moved = slots.map(i => cards[i]).sort((a, b) => rank.get(String(a.id)) - rank.get(String(b.id)))
    const updated = cards.slice()
    slots.forEach((slot, k) => { updated[slot] = moved[k] })
    await firestore.collection("decks").doc(`${username}-${deck}`).update({ [list]: updated })
}

// The part of a deck a card is in, or goes to: obj.list when it's given ("sideDeck"), otherwise the
// Extra Deck or the Main Deck, by its kind.
const pileOf = (obj) => obj.list || (isExtraDeckCard(obj.card) ? "extraDeck" : "mainDeck")

const deleteCard = async (obj) => {
    const pile = pileOf(obj)
    const { [pile]: cards = [] } = await retrieveCardsFromDeck(obj)
    await firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).set({ [pile]: cards.filter(card => card.id != obj.card.id) }, { merge: true })
}
// Sets a card's number of copies to obj.val; 0 removes it.
const removeCardsFromDeck = async (obj) => {
    const pile = pileOf(obj)
    const { [pile]: cards = [] } = await retrieveCardsFromDeck(obj)
    const card = cards.find(c => c.id == obj.card.id)
    if (!card) return
    if (obj.val == 0) await deleteCard(obj)
    else await setCopies(obj, pile, cards, card, obj.val)
}
// Moves one copy of a card between a deck's Main or Extra Deck and its Side Deck. Answers false when
// the Side Deck is full.
const moveCardCopy = async ({ username, deck, card, from, to }) => {
    const moved = moveCopy(await retrieveCardsFromDeck({ username, deck }), card.id, from, to)
    if (!moved) return false
    await firestore.collection("decks").doc(`${username}-${deck}`).update(moved)
    return true
}

const alterBoard = async (obj) => {
    console.log("ummm", obj)
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}.${obj.location[1]}`]: obj.zone });
}
const alterLinkZone = async (obj) => {
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}`]: obj.updates })
}
const requestAccessToGraveyard = async (obj) => {
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.board}.requestingAccessToGraveyard`]: { popupVisible: true, approved: false } });
}
const requestAccessToHand = async (obj) => {
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.board}.requestingAccessToHand`]: { popupVisible: true, approved: false } });
}
// Answering a request to see a hand or graveyard. Each is one write, so the server sees an
// approval or a decline whole. obj: { hostUsername, board1 (the asked player's board), board2
// (the asker's) }, plus declinedBy (a username) when the asked player said no, which the duel
// log records. Without declinedBy, dismissing just clears the request (after a look, say).
const answerRequest = (flag, obj, approved) => firestore.collection("rooms").doc(obj.hostUsername).update({
    [`${obj.board1}.${flag}`]: { popupVisible: false, approved: false },
    [`${obj.board2}.${flag}`]: { popupVisible: false, approved },
    ...(obj.declinedBy ? { "duel.event": { by: obj.declinedBy, kind: "declined", zone: flag === "requestingAccessToHand" ? "hand" : "graveyard" } } : {}),
})
const dismissRequestAccessToHand = (obj) => answerRequest("requestingAccessToHand", obj, false)
const approveAccessToHand = (obj) => answerRequest("requestingAccessToHand", obj, true)
const dismissRequestAccessToGraveyard = (obj) => answerRequest("requestingAccessToGraveyard", obj, false)
const approveAccessToGraveyard = (obj) => answerRequest("requestingAccessToGraveyard", obj, true)

const doubleAlterBoard = async (obj) => {
    // await doubleAlterBoard({ location: cardInfo, zoneOne: boardCopy["graveyard"], zoneTwo: boardCopy[cardZone], hostUsername: this.state.hostedBy })

    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}.${obj.location[1]}`]: obj.zoneTwo });
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}.graveyard`]: obj.zoneOne });

}
// const manageCardOnBoard = async (obj) => {
//     firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.cardInfo[0]}.${obj.cardInfo[1]}`]: obj.zone })
// }
// Keeps a copy of a card image on the local server so decks still show it if YGOPRODeck
// is unreachable. Falls back to the original URL when the copy fails.
const uploadImageAsync = async (imageUrl, id) => {
    try {
        return await storage.mirror(imageUrl, `${id}.jpg`)
    } catch (err) {
        console.warn("Couldn't copy card image, using the original", err)
        return imageUrl
    }
}
// Adds a card to a deck, or sets its quantity (obj.val). Returns a reason instead when the 2014
// Forbidden & Limited list doesn't allow it: "forbidden", or "max quantity reached" when the deck
// already has as many copies as that card may have (counted by name, across all
// of it), or "side full". obj.list "sideDeck" puts it in the Side Deck.
const addCardsToDeck = async (obj) => {
    const pile = pileOf(obj)
    if (limitOf(obj.card) === 0) return "forbidden"
    if (obj.val === undefined) {
        const { mainDeck = [], extraDeck = [], sideDeck = [] } = (await retrieveCardsFromDeck(obj)) || {}
        const copies = [...mainDeck, ...extraDeck, ...sideDeck].filter(card => card.name === obj.card.name).reduce((n, card) => n + (Number(card.quantity) || 1), 0)
        if (copies >= limitOf(obj.card)) return "max quantity reached"
        if (pile === "sideDeck" && cardCount(sideDeck) >= SIDE_MAX) return "side full"
    }
    console.log("beans, toast", obj)
    const cardRef = firestore.collection('cards').doc(obj.card.id)
    let oldImgs = obj.card.card_images[0]
    let cardImgUrlSmall;
    let cardImgUrl;
    await cardRef.get().then(async (docSnapshot) => {
        if (!docSnapshot.exists) {
            console.log("card doesn't exist")

            const uploadURL = await uploadImageAsync(oldImgs['image_url'], oldImgs.id)
            const uploadURLSmall = await uploadImageAsync(oldImgs['image_url_small'], `${oldImgs.id}_small`)
            obj.card.card_images[0].image_url = uploadURL
            obj.card.card_images[0].image_url_small = uploadURLSmall
            cardImgUrl = uploadURL
            cardImgUrlSmall = uploadURLSmall
            cardRef.set(obj.card)

        } else {
            let storedCard = docSnapshot.data()

            cardImgUrlSmall = storedCard.card_images[0].image_url_small
            cardImgUrl = storedCard.card_images[0].image_url
        }
    });

    const { [pile]: cards = [] } = await retrieveCardsFromDeck(obj)
    const saved = cards.find(card => card.id == obj.card.id)
    if (saved) {
        // Adding from search passes no val: that means one more copy. (It used to save
        // the quantity as undefined, which showed as "x" and made the totals "NaN".)
        // The April 2014 list's limit (server/shared/banlist.js), not today's (banlist_info).
        const next = obj.val ?? (Number(saved.quantity) || 1) + 1
        await setCopies(obj, pile, cards, saved, Math.min(next, limitOf(obj.card)))
    } else {
        // A copy: the same card may be in another part of the deck, with its own quantity.
        const [picture, ...others] = obj.card.card_images
        const card = { ...obj.card, set: false, quantity: 1, card_images: [{ ...picture, image_url_small: cardImgUrlSmall, image_url: cardImgUrl }, ...others] }
        await firestore.collection("users").doc(obj.username).set({ hasUpdates: true }, { merge: true })
        await firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).update({ [pile]: [...cards, card] })
    }
}


const retrieveDeckInfo = (username) => {
    return firestore.collection("users").doc(username).get().then(info => info.data())
}
// Which Token picture a deck uses (a key from the server's /tokens list), or null for the app's own.
const setDeckToken = async ({ username, deck, token }) => {
    await firestore.collection("decks").doc(`${username}-${deck}`).update({ token: token || null })
}

const retrieveCardsFromDeck = async (obj) => {
    return firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).get().then(info => info.data())
}

// The duel this player's app has open: its room, and whether they're its host.
const setOpenRoom = (username, room, hosting) => firestore.collection("users").doc(username).set({ hostedBy: room, hosting }, { merge: true })

// Opens a room beside any duels already going, and answers its id. invited: a friend's username
// makes it private to them (see sendDuelInvite). format: "duel", or "match" for best two out of three.
const hostDuel = async (username, invited = "", format = "duel") => {
    const room = await openDuelRoom({ username, invited, format })
    await setOpenRoom(username, room, true)
    return room
}


const updateLifePoints = (obj) => {
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}.${obj.location[1]}`]: obj.lifePoints });

}


// Joins a room by its id. The room comes first: it may have been taken meanwhile.
const joinDuel = async ({ room, username }) => {
    await firestore.collection("rooms").doc(room).update({ opponent: username })
    await firestore.collection("users").doc(username).update({ hostedBy: room, hosting: false, duelInvites: FieldValue.arrayRemove(room) })
}

// ---- duel invites ----
// Inviting a friend opens a room that only they can join (room.invited) and adds the room's id
// to the friend's duelInvites, which their home page watches. An invite lasts as long as the
// room is open and waiting: when the host leaves, the room goes and the invite with it.
// Lists the invite on the friend's profile, then pushes it to their phones. The push is a
// bonus: if it fails, the invite still shows up when they open the app.
const sendDuelInvite = async ({ from, to, room }) => {
    await firestore.collection("users").doc(to).update({ duelInvites: FieldValue.arrayUnion(room) })
    pushDuelInvite(from, to, room).catch(() => {})
}

// The invites to this player that can still be taken up: [{ room, username, imageURL }], newest
// rooms first. Invites whose room has closed are tidied away.
const openDuelInvites = async (username, invites) => {
    if (!invites) invites = ((await firestore.collection("users").doc(username).get()).data() || {}).duelInvites || []
    if (!invites.length) return []
    const now = await serverNow()
    const open = [], gone = []
    for (const id of invites) {
        const room = (await firestore.collection("rooms").doc(id).get()).data()
        const waiting = room && room.invited === username && room.opponent === "" && !room.inviteDeclined &&
            typeof room.lastSeen === "number" && now - room.lastSeen < ROOM_STALE_MS
        if (waiting) open.push({ ...(await retrieveDeckInfo(room.host || id)), room: id, invitedAt: room.lastSeen, match: room.format === "match" })
        else gone.push(id)
    }
    if (gone.length) firestore.collection("users").doc(username).update({ duelInvites: FieldValue.arrayRemove(...gone) }).catch(() => { })
    return open
}

// Turning an invite down tells the host, whose waiting screen says so.
const declineDuelInvite = async ({ username, room: id }) => {
    await firestore.collection("users").doc(username).update({ duelInvites: FieldValue.arrayRemove(id) })
    const room = (await firestore.collection("rooms").doc(id).get()).data()
    if (room && room.invited === username && room.opponent === "") {
        await firestore.collection("rooms").doc(id).update({ inviteDeclined: true })
    }
}

// Leaving ends the duel for both players: the host's room closes, or the guest's place empties.
const leaveDuel = async ({ username, room, hosting }) => {
    if (hosting) await firestore.collection("rooms").doc(room).delete()
    else await firestore.collection("rooms").doc(room).set({ opponent: "" }, { merge: true })
    await setOpenRoom(username, "", false)
}

const listenForBoardUpdates = (obj) => {
    return firestore.collection("rooms").doc(obj).onSnapshot(function (doc) { return doc.data() })
}
const addFriend = async (obj) => {
    await firestore.collection("users").doc(obj.username).update({
        "friends": FieldValue.arrayUnion(obj.name)
    })
    await firestore.collection("users").doc(obj.name).update({
        "friends": FieldValue.arrayUnion(obj.username)
    })
    await firestore.collection("users").doc(obj.username).update({
        "friendRequests": FieldValue.arrayRemove(obj.name)
    })
}
const deleteFriendRequest = async (obj) => {
    await firestore.collection("users").doc(obj.username).update({
        "friendRequests": FieldValue.arrayRemove(obj.name)
    })
}


// A host's open dueling room checks in this often; rooms that stop checking in (the host's
// app closed without leaving the duel) drop out of the room list.
const ROOM_HEARTBEAT_MS = 30 * 1000
const ROOM_STALE_MS = 2 * 60 * 1000

const keepRoomAlive = (hostUsername) => {
    return firestore.collection("rooms").doc(hostUsername).update({ lastSeen: FieldValue.serverTimestamp() })
        .catch(() => { }) // the room may already be gone
}

const returnAvailableDuels = (username) => joinableRooms(username)
const retrieveFriendInfo = async (user) => {
    let r = []
    let f = []
    let { friendRequests, friends } = await firestore.collection("users").doc(user).get().then(info => info.data())
    for (const request of friendRequests) {
        let info = await retrieveDeckInfo(request)
        r.push(info)
    }
    for (const friend of friends) {
        let info = await retrieveDeckInfo(friend)
        f.push(info)
    }
    return { requests: r, friends: f }

}

const sendFriendRequest = async (obj) => {
    await firestore.collection("users").doc(obj.item.username).update({
        "friendRequests": FieldValue.arrayUnion(obj.username)
    })

    //add the current user's username to the passed in item's friend request array in db

}

const updateUser = (username, obj) => {
    firestore.collection("users").doc(username).update(obj)
        .then(function () {
            return true
        }).catch(function (error) {
            return false
        });
}
const highlightCard = ({ location, hostUsername }) => {
    // firestore.collection("rooms").doc(hostUsername).update({})
    // firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}.${obj.location[1]}`]: obj.zone });

    console.log("highlight the card at", location, "on the board hosted by", hostUsername)
}


export { ROOM_HEARTBEAT_MS, setDeckToken, keepRoomAlive, updateUser, updateUserInfo, updateMainDeckInfo, retrieveDeckInfo, retrieveCardsFromDeck, addCardsToDeck, deleteDeck, deleteCard, removeCardsFromDeck, moveCardCopy, reorderDeckCards, hostDuel, returnAvailableDuels, setOpenRoom, joinDuel, sendDuelInvite, openDuelInvites, declineDuelInvite, listenForBoardUpdates, leaveDuel, alterBoard, doubleAlterBoard, requestAccessToGraveyard, approveAccessToGraveyard, dismissRequestAccessToGraveyard, updateLifePointsField, alterLinkZone, addFriend, retrieveFriendInfo, deleteFriendRequest, sendFriendRequest, updateLifePoints, highlightCard, requestAccessToHand, dismissRequestAccessToHand, approveAccessToHand }
