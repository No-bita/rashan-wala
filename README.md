# Rashan-Wala prototype

One app for customers and shopkeepers, plus a small team page. One server, one SQLite file. The delivery app is parked until v2 and switched off.

    npm install
    npm run build
    npm run demo      # made-up shops and people, only into an empty database. Prints each person's login code once
    TEAM_CODE=choose-your-own npm start

- App: http://localhost:4000/
- Team page: http://localhost:4000/team/ (approve shops, give login codes, add Hindi names)

Needs Node 22.19 or newer. A database made by the first version will not open; run the demo again on a new file.

Shopkeepers: Dashboard, My items, Orders and My shop, with khata opened from the Dashboard.

- `npm test` checks the order, khata, access, location, referral and Hindi rules.
- `NODE_PATH=$(npm root -g) node test/walkthrough.cjs <folder>` runs the full flow in browsers (needs Playwright). It uses its own throwaway database.
- `npm run test:cloud` runs the same rule checks inside Cloudflare's local engine. `CLOUD=1` before the walkthrough command does the same for the browser flow (run `npm run build:site` first).
- `npm run report` prints the agreed two-week success numbers.
- Settings: `PORT`, `DB_FILE`, `TEAM_CODE` (any length; a long one is safer, because the team page shows everyone's details).

## Logging in during the beta

- Customers look around freely and give a name and phone number right before their first order. **Nothing checks that the number is theirs**, so anyone who types it sees that customer's orders and khata. Use made-up people only, and add a real check to `/api/join` in `server/app.js` before real customers use this.
- The shopkeeper side needs the shared code in `SHOP_CODE` (in `wrangler.jsonc`; on an ordinary server, set it as an environment variable). It works with any phone number, so anyone who knows it can open any shop. Personal codes from the team page also work. Remove `SHOP_CODE` before real shopkeepers join.

## Cloudflare version

The same server and rules run on Cloudflare's free plan. `worker/index.js` is the entry and `wrangler.jsonc` the settings. All data lives in one SQLite-backed Durable Object.

- Try it on this computer: put `TEAM_CODE=choose-your-own` in a file called `.dev.vars`, then `npm run build:site` and `npm run cloud`.
- Put it online: `npm run deploy` from the owner's own Cloudflare login, then `npx wrangler secret put TEAM_CODE`. Until that is set, nobody can open the team page.
- First run: open `/team/`, press **Add sample data**. **Start again** there wipes everything and refills it, but only while every phone number starts with 1.
- Free plan: 100,000 requests a day. Open screens check orders every 8 seconds and everything else once a minute.
- `npm run report` works on a local database only. For the online one, load a backup first.

## Backup and moving away

The team page has **Download backup**. Load it anywhere with `DB_FILE=new.db npm run restore -- backup.json`. Login codes and people's exact positions are left out, so everyone needs a new code afterwards. The file has names, phone numbers and addresses: keep it private.

On an ordinary server, use https, set `TEAM_CODE`, and pass `behindProxy: true` to `createApp` if one proxy sits in front.

To add another category, extend `server/catalog.js`. Orders and khata do not depend on it. Localities are in the same file.

## Offline test APK
`phone/` packs the same screens and server code into one Android app that runs without internet, on sample data kept on that phone. Orders never reach another phone. The dark bar at the top (test APK only) switches between people. `phone/build-apk.sh` says what it needs; never put the signing key in GitHub. `node test/order.cjs <folder for pictures>` follows one item from the shop's shelf to a completed order.

`node test/location.cjs <folder for pictures>` checks giving, refusing and failing to get the phone's location.

`node test/shopkeeper.cjs <folder for pictures>` checks the mistakes that would cost a shopkeeper money.

`node test/closing.cjs <folder for pictures>` checks closing time, wrong codes and finishing without a code.

`node test/busy.cjs <folder for pictures>` checks a busy counter: repeating bell, order of orders, double taps, kept bills, search.

Check the APK with `node test/phone.cjs <folder for pictures>`.
