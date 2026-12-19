class Shuffle {
    constructor(cards) {
        this.cards = cards
    }
    shuffleDeck = function () {
        var m = this.cards.length, t, i;
        while (m) {
            i = Math.floor(Math.random() * m--);
            t = this.cards[m];
            this.cards[m] = this.cards[i];
            this.cards[i] = t;
        }
        return this.cards;
    }
    drawCard = function () {
        return this.cards.shift()
    }

}

export default Shuffle