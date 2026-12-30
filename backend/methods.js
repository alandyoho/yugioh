import { limitOf } from '../server/shared/banlist'
import { firestore, auth, storage, FieldValue, serverNow, pushDuelInvite } from "./client"
import { isExtraDeckCard } from "../src/utils/extraDeck"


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

const deleteCard = async (obj) => {
    const { mainDeck, extraDeck } = await retrieveCardsFromDeck(obj)

    if (isExtraDeckCard(obj.card)) {
        const filteredCard = extraDeck.filter(card => card.id != obj.card.id)
        await firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).set({
            "extraDeck": filteredCard
        }, { merge: true })
    } else {
        const filteredCard = mainDeck.filter(card => card.id != obj.card.id)
        await firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).set({
            "mainDeck": filteredCard
        }, { merge: true })
    }
}
const removeCardsFromDeck = async (obj) => {
    //check quantity property.
    const { mainDeck, extraDeck } = await retrieveCardsFromDeck(obj)
    if (isExtraDeckCard(obj.card)) {
        const filt = extraDeck.filter(card => card.id == obj.card.id)
        if (filt.length && obj.val == 0) {
            await deleteCard(obj)
        } else {
            await setCopies(obj, "extraDeck", extraDeck, filt[0], obj.val)
        }
    } else {
        // //
        const filt = mainDeck.filter(card => card.id == obj.card.id)
        if (filt.length && obj.val == 0) {
            await deleteCard(obj)
        } else {
            await setCopies(obj, "mainDeck", mainDeck, filt[0], obj.val)
        }
    }
    //if quantity property === 1
    //delete card from deck
    //else
    //decrement quantity property by 1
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
// already has as many copies as that card may have (counted by name, across both decks).
const addCardsToDeck = async (obj) => {
    if (limitOf(obj.card) === 0) return "forbidden"
    if (obj.val === undefined) {
        const { mainDeck = [], extraDeck = [] } = (await retrieveCardsFromDeck(obj)) || {}
        const copies = [...mainDeck, ...extraDeck].filter(card => card.name === obj.card.name).reduce((n, card) => n + (Number(card.quantity) || 1), 0)
        if (copies >= limitOf(obj.card)) return "max quantity reached"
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







    if (isExtraDeckCard(obj.card)) {
        const { extraDeck } = await retrieveCardsFromDeck(obj)
        const filt = extraDeck.filter(card => card.id == obj.card.id)
        //check if card exists in "deck" model
        //if exists, increase quantity property by one 

        // The April 2014 list's limit (server/shared/banlist.js), not today's (banlist_info).
        const maxQuant = limitOf(obj.card)
        if (filt.length) {
            // Adding from search passes no val: that means one more copy. (It used to save
            // the quantity as undefined, which showed as "x" and made the totals "NaN".)
            const current = Number(filt[0].quantity) || 1
            const next = obj.val ?? current + 1
            if (obj.val === undefined && current >= maxQuant) return "max quantity reached"
            // const quant = filt[0].quantity
            await setCopies(obj, "extraDeck", extraDeck, filt[0], Math.min(next, maxQuant))
        } else {
            obj.card.set = false
            obj.card.quantity = 1
            obj.card.card_images[0].image_url_small = cardImgUrlSmall
            obj.card.card_images[0].image_url = cardImgUrl
            console.log("new card", obj.card)
            await firestore.collection("users").doc(obj.username).set({ hasUpdates: true }, { merge: true })
            return firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).update({
                "extraDeck": FieldValue.arrayUnion(obj.card)
            })
        }

    } else {
        const { mainDeck } = await retrieveCardsFromDeck(obj)
        const filt = mainDeck.filter(card => card.id == obj.card.id)

        // The April 2014 list's limit (server/shared/banlist.js), not today's (banlist_info).
        const maxQuant = limitOf(obj.card)
        //check if card exists in "deck" model
        //if exists, increase quantity property by one 
        if (filt.length) {
            // Adding from search passes no val: that means one more copy. (It used to save
            // the quantity as undefined, which showed as "x" and made the totals "NaN".)
            const current = Number(filt[0].quantity) || 1
            const next = obj.val ?? current + 1
            if (obj.val === undefined && current >= maxQuant) return "max quantity reached"
            // const quant = filt[0].quantity
            await setCopies(obj, "mainDeck", mainDeck, filt[0], Math.min(next, maxQuant))
        } else {
            obj.card.set = false
            obj.card.quantity = 1
            obj.card.card_images[0].image_url_small = cardImgUrlSmall
            obj.card.card_images[0].image_url = cardImgUrl
            console.log("card!!!", obj.card)
            await firestore.collection("users").doc(obj.username).set({ hasUpdates: true }, { merge: true })
            return firestore.collection("decks").doc(`${obj.username}-${obj.deck}`).update({
                "mainDeck": FieldValue.arrayUnion(obj.card)
            })
        }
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

// invited: a friend's username makes the room private to them (see sendDuelInvite).
// format: "duel", or "match" for best two out of three (the server's match.js).
const hostDuel = async (obj, invited = "", format = "duel") => {
    const opened = firestore.collection("rooms").doc(obj).set({ host: obj, opponent: "", invited, format, inviteDeclined: false, lastSeen: FieldValue.serverTimestamp(), linkZones: [{ card: { exists: false, defensePosition: false, user: "" } }, { card: { exists: false, defensePosition: false, user: "" } }], hostBoard: { lifePoints: 8000, requestingAccessToGraveyard: { popupVisible: false, approved: false }, requestingAccessToHand: { popupVisible: false, approved: false }, hand: [], link: [{ card: { exists: false } }, { card: { exists: false } }], st: [{ card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }], m1: [{ card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }], m2: [{ card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }], graveyard: [], extraDeck: [], banishedZone: [] }, guestBoard: { lifePoints: 8000, requestingAccessToGraveyard: { popupVisible: false, approved: false }, requestingAccessToHand: { popupVisible: false, approved: false }, hand: [], link: [{ card: { exists: false } }, { card: { exists: false } }], st: [{ card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }], m1: [{ card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }], m2: [{ card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }, { card: { exists: false, defenseMode: false } }], graveyard: [], extraDeck: [], banishedZone: [] } })
    // Waited for: the duel screen reads this flag to know which side of the board is yours.
    await firestore.collection("users").doc(obj).set({ hosting: true }, { merge: true })
    return opened
}


const updateLifePoints = (obj) => {
    firestore.collection("rooms").doc(obj.hostUsername).update({ [`${obj.location[0]}.${obj.location[1]}`]: obj.lifePoints });

}


// Waited for, like hostDuel: the duel screen reads hostedBy to find the room and your side of it.
const joinDuel = async (obj) => {
    await Promise.all([
        firestore.collection("rooms").doc(obj.hostUsername).update({ opponent: obj.username }),
        firestore.collection("users").doc(obj.username).update({ hostedBy: obj.hostUsername, duelInvites: FieldValue.arrayRemove(obj.hostUsername) }),
    ])
}

// ---- duel invites ----
// Inviting a friend opens a room that only they can join (room.invited) and adds the host's name
// to the friend's duelInvites, which their home page watches. An invite lasts as long as the
// room is open and waiting: when the host leaves, the room goes and the invite with it.
// Lists the invite on the friend's profile, then pushes it to their phones. The push is a
// bonus: if it fails, the invite still shows up when they open the app.
const sendDuelInvite = async ({ from, to }) => {
    await firestore.collection("users").doc(to).update({ duelInvites: FieldValue.arrayUnion(from) })
    pushDuelInvite(from, to).catch(() => {})
}

// The invites to this player that can still be taken up: [{ username, imageURL }], newest
// rooms first. Invites whose room has closed are tidied away.
const openDuelInvites = async (username, invites) => {
    if (!invites) invites = ((await firestore.collection("users").doc(username).get()).data() || {}).duelInvites || []
    if (!invites.length) return []
    const now = await serverNow()
    const open = [], gone = []
    for (const host of invites) {
        const room = (await firestore.collection("rooms").doc(host).get()).data()
        const waiting = room && room.invited === username && room.opponent === "" && !room.inviteDeclined &&
            typeof room.lastSeen === "number" && now - room.lastSeen < ROOM_STALE_MS
        if (waiting) open.push({ ...(await retrieveDeckInfo(host)), invitedAt: room.lastSeen, match: room.format === "match" })
        else gone.push(host)
    }
    if (gone.length) firestore.collection("users").doc(username).update({ duelInvites: FieldValue.arrayRemove(...gone) }).catch(() => { })
    return open
}

// Turning an invite down tells the host, whose waiting screen says so.
const declineDuelInvite = async ({ username, host }) => {
    await firestore.collection("users").doc(username).update({ duelInvites: FieldValue.arrayRemove(host) })
    const room = (await firestore.collection("rooms").doc(host).get()).data()
    if (room && room.invited === username && room.opponent === "") {
        await firestore.collection("rooms").doc(host).update({ inviteDeclined: true })
    }
}

const leaveDuel = async (obj) => {
    const username = obj[0]
    const hostedBy = obj[1]
    if (obj.length > 2) {
        return firestore.collection("users").doc(username).set({ hostedBy: "", hosting: false }, { merge: true })
    }
    if (username == hostedBy) {
        //request is being made by room host
        //delete room from database
        await firestore.collection("rooms").doc(hostedBy).delete()
        //
    } else {
        //request is being made by room guest
        //delete opponent property on room
        await firestore.collection("rooms").doc(hostedBy).set({ opponent: "" }, { merge: true })
        //
    }
    await firestore.collection("users").doc(username).set({ hostedBy: "", hosting: false }, { merge: true })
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

// The duel this player is in, if it's still going: { host, opponentName } or null. Used to offer
// "Return to your duel" after the app was closed or reloaded mid-duel.
const findActiveDuel = async (username) => {
    const me = (await firestore.collection("users").doc(username).get()).data() || {}
    const host = me.hosting ? username : me.hostedBy
    if (!host) return null
    const room = (await firestore.collection("rooms").doc(host).get()).data()
    // Between a Match's duels the last one is over, but there's still one to come back to.
    if (!room || !room.opponent || !room.duel || (room.duel.result && !(room.match && !room.match.over))) return null
    if (room.host !== username && room.opponent !== username) return null
    return { host, opponentName: room.host === username ? room.opponent : room.host }
}

const returnAvailableDuels = async (requestId) => {
    const snapshot = await firestore.collection('rooms').get()
    // Compare against the server's clock, read back from a timestamp it just wrote, not this device's.
    const now = await serverNow()
    const docsWithRequestIdFiltered = snapshot.docs.filter(doc => doc.id != requestId).map(d => d.data())
        .filter(c => c.opponent === "" && typeof c.lastSeen === "number" && now - c.lastSeen < ROOM_STALE_MS)
        // A room opened for an invited friend is private to them; theirs comes first.
        .filter(c => !c.invited || (c.invited === requestId && !c.inviteDeclined))
        .sort((a, b) => (b.invited ? 1 : 0) - (a.invited ? 1 : 0))
        .map(d => ({ host: d.host, invitedYou: !!d.invited, match: d.format === "match" }))
    let requests = []
    for (const { host, invitedYou, match } of docsWithRequestIdFiltered) {
        let info = await retrieveDeckInfo(host)
        requests.push({ ...info, invitedYou, match })
    }
    return requests
}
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


export { ROOM_HEARTBEAT_MS, setDeckToken, keepRoomAlive, updateUser, updateUserInfo, updateMainDeckInfo, retrieveDeckInfo, retrieveCardsFromDeck, addCardsToDeck, deleteDeck, deleteCard, removeCardsFromDeck, reorderDeckCards, hostDuel, returnAvailableDuels, findActiveDuel, joinDuel, sendDuelInvite, openDuelInvites, declineDuelInvite, listenForBoardUpdates, leaveDuel, alterBoard, doubleAlterBoard, requestAccessToGraveyard, approveAccessToGraveyard, dismissRequestAccessToGraveyard, updateLifePointsField, alterLinkZone, addFriend, retrieveFriendInfo, deleteFriendRequest, sendFriendRequest, updateLifePoints, highlightCard, requestAccessToHand, dismissRequestAccessToHand, approveAccessToHand }
