# yugioh


This here is a fully functional, mobile friendly yugioh simulator. You can do a whole lotta fun stuff, like create decks using any card you want, search for and add friends also using the app, and...of course...DUEL. If releasing this bad boy to the public were legal, I would have done so already. If you're a programmer and a yugioh fan, please feel free to fork this bad boy, and try it out. 

## Running it

Everything runs on your own computer; there's no cloud backend anymore. You need Node 24 or newer.

1. Start the server (accounts, decks, duels and live updates). See [server/README.md](server/README.md).

   ```bash
   cd server && npm install && npm start
   ```

2. In another terminal, start the app:

   ```bash
   npm install
   npx expo start
   ```

   Open it in Expo Go on a phone on the same Wi-Fi, or press `w` for the web version.

Card search and card images come from the public [YGOPRODeck API](https://ygoprodeck.com/api-guide/).
