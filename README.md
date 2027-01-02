# Rashan-Wala

One app for customers and shopkeepers, plus a small team page. One server, one SQLite file. The delivery app is parked until v2 and switched off.

    npm install
    npm run build
    npm run sample    # made-up shops and people, only into an empty database. Prints each person's login code once
    TEAM_CODE=choose-your-own npm start

- App: http://localhost:4000/
- Team page: http://localhost:4000/team/ (approve shops, give login codes, add Hindi names)

Needs Node 22.19 or newer. A database made by the first version will not open; start with a new file.

Shopkeepers: Dashboard, My items, Orders and My shop, with khata opened from the Dashboard.

- `npm test` checks the order, khata, access, location, referral and Hindi rules.
- `NODE_PATH=$(npm root -g) node test/walkthrough.cjs <folder>` runs the full flow in browsers (needs Playwright). It uses its own throwaway database.
- `npm run test:cloud` runs the same rule checks inside Cloudflare's local engine. `CLOUD=1` before the walkthrough command does the same for the browser flow (run `npm run build:site` first).
- `npm run report` prints the agreed two-week success numbers.
- Settings: `PORT`, `DB_FILE`, `TEAM_CODE` (any length; a long one is safer, because the team page shows everyone's details).

## Logging in during the beta

- Login asks for the phone number first (`/api/who`). A customer goes straight in, a new number gives a name, a shop's number needs its password, and a number that is both is asked whether they want to buy or sell. Checkout always finishes the order as a customer.
- **Nothing checks that a customer's number is theirs**, so anyone who types it sees that customer's orders and khata. Use made-up people only, and add a real check to `/api/join` in `server/app.js` before real customers use this.
- `/api/who` tells anyone whether a number belongs to a customer or a shop. It is limited to 60 tries per network in 10 minutes.
- A shopkeeper logs in once with the code from the team page, then makes their own password (at least 6 letters or numbers). If they forget it, the team gives a new code, which ends the old password.
- While the sample data is there, the shared code in `SHOP_CODE` also opens any shop. It ends when the team removes the sample data.

## Cloudflare version

The same server and rules run on Cloudflare's free plan. `worker/index.js` is the entry and `wrangler.jsonc` the settings. All data lives in one SQLite-backed Durable Object.

- Try it on this computer: put `TEAM_CODE=choose-your-own` in a file called `.dev.vars`, then `npm run build:site` and `npm run cloud`.
- Put it online: `npm run deploy` from the owner's own Cloudflare login, then `npx wrangler secret put TEAM_CODE`. Until that is set, nobody can open the team page.
- First run: open `/team/`. Shops and customers appear there as they join. No sample data goes online.
- Free plan: 100,000 requests a day. Open screens check orders every 8 seconds and everything else once a minute.
- `npm run report` works on a local database only. For the online one, load a backup first.

## Android app

`android/` makes an APK that opens the live site full screen, using Google's Trusted Web Activity library. Screens and rules come from the site, so only changes to the icon, name, address or permissions need a new APK. For each new one, raise `versionCode` in `android/build.gradle`.

Needs Java 17 or newer, Gradle 8.13 or newer (8.x), and an Android SDK with platform 36 and build tools 35.0.1.

    cd android
    ANDROID_HOME=<sdk folder> KEY=<full path to key file> KEYPASS=<password> gradle assembleRelease    # makes build/outputs/apk/release/

- The key and its password never go in GitHub. Keep a safe copy: without the key, no phone can update, and everyone must uninstall the app first.
- `apps/main/public/.well-known/assetlinks.json` tells phones that this app belongs to the site. Put the site online with it before giving out the APK. Until then the app still works, but with a browser bar on top, and alerts come from Chrome. A new key needs its SHA-256 there too (`apksigner verify --print-certs <apk>`).
- Only the app's own page opens in the app. The team page (`/team/`) stays in the browser.

## Backups

- **Every night at 2 am India time** everything is saved to a second store (`Vault` in `worker/index.js`; the time is in `wrangler.jsonc`). The last 14 nights stay, plus 5 made by hand or before going back. On an ordinary server the same copies go to `<DB_FILE>.backups`.
- **Going back:** team page, Backups, Go back. It replaces everything with that copy, after saving the present first, so it can be undone. Passwords come back too. Customers' exact locations are not kept.
- **Download backup** makes a file for another computer: `DB_FILE=new.db npm run restore -- backup.json`. Login codes and exact locations are left out, so everyone needs a new code. It cannot yet be loaded into Cloudflare. It has names, phone numbers and addresses: keep it private.
- The nightly copies are in the same Cloudflare account as the app, so they do not help if the account itself is lost.

## Letting AI tools read the screens

The app draws itself on the phone, so tools without JavaScript see nothing. While the sample data is there, `/ui/` has a plain copy of every customer and shopkeeper screen (picture, words and page code), and `/llms.txt` lists them. Removing the sample data switches both off. The copies come from made-up people on the computer that makes them, never from the online data, and they do **not** follow changes by themselves. After changing a screen:

    npm run build:site && NODE_PATH=$(npm root -g) node test/screens.cjs && npm run build:site

`node test/crawl.cjs <folder>` checks what a crawler gets, before and after (`CLOUD=1` for Cloudflare's local engine).

## When something breaks

Server mistakes and broken screens are listed at the top of the team page (`server/faults.js`), with names, numbers and typed text taken out. People see a page with one button instead of a white screen. If the whole app is down, the team page is down too, so nothing can show there.

On an ordinary server, use https, set `TEAM_CODE`, and pass `behindProxy: true` to `createApp` if one proxy sits in front.

To add another category, extend `server/catalog.js`. Orders and khata do not depend on it. Localities are in the same file.

## Browser checks
`node test/order.cjs <folder for pictures>` follows one item from the shop's shelf to a completed order.

`node test/location.cjs <folder for pictures>` checks giving, refusing and failing to get the phone's location.

`node test/shopkeeper.cjs <folder for pictures>` checks the mistakes that would cost a shopkeeper money.

`node test/closing.cjs <folder for pictures>` checks closing time, wrong codes and finishing without a code.

`node test/busy.cjs <folder for pictures>` checks a busy counter: repeating bell, order of orders, double taps, kept bills, search.

`node test/direct.cjs <folder for pictures>` checks orders with only listed items: bills the shop changes, and khata.
`node test/quick.cjs <folder for pictures>` checks the shopkeeper's shortest path, alerts and ended logins.

`node test/checkout.cjs <folder for pictures>` checks the delivery charge, the kept address and a repeat order in one tap.

`node test/back.cjs <folder for pictures>` checks the phone's back button on every kind of screen (see `shared/back.js`; a new screen that should not lead back to the first tab needs a line in `above()` in `apps/main/session.js`).

`node test/login.cjs <folder for pictures>` checks the number-first login, buy or sell, and shopkeepers' passwords.

`node test/backup.cjs <folder for pictures>` checks the nightly backup, going back, and broken screens, in Cloudflare's local engine.
