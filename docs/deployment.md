# Deployment

Every push runs the checks. When they pass on `main`, `.github/workflows/ci.yml` also deploys:

**Server** (optional), to Cloudflare Workers. It holds your Transitland key. To set up:

1. Create a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and open Workers & Pages once, to choose your `workers.dev` name.
2. Create an [API token](https://dash.cloudflare.com/profile/api-tokens) from the "Edit Cloudflare Workers" template.
3. Add three repository secrets (Settings > Secrets and variables > Actions): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (shown under Workers & Pages) and `TRANSITLAND_API_KEY`. For live times without waiting, add your [511 token](https://511.org/open-data/token) as `API_KEY_511`, which must not be used elsewhere, because the server needs nearly all of its 60 requests an hour.
4. Run the CI workflow on `main`, then put the server's address in `src/config.ts` and your website's in `ALLOWED_ORIGINS` in `worker/wrangler.jsonc`. In a fork, use your own server's address there, or leave it empty.

### Limits

The server is not a way into Transitland: it only answers `/nearby`, with the next departures around one place, and `/status`, which says whether the monthly limit is reached, whether its station list is up to date, and how old its live times are. Other websites cannot use it, though scripts can ignore that. It also limits requests to Transitland, in `worker/wrangler.jsonc`: 10,000 a calendar month (UTC) as a hard cap, 1,000 a day in all, and 640 a day for each visitor, who may use them within an hour. Shared answers are free. Past a limit it gives answers up to 30 minutes old, and then says it is busy. To spread the month's requests evenly, lower the daily limit to about 320.

**Website**, to GitHub Pages. To set up, go to the repository's Settings > Pages and set Source to "GitHub Actions". You can add a custom domain on the same page, then run the workflow again so that links use it.

**iOS app**, to TestFlight, when the app itself changed. GitHub builds it, which is free for public repositories. Expo stores the signing certificate and passes the build to Apple. To set up, once, on your own computer:

1. Create a free [Expo account](https://expo.dev/signup). You also need a paid Apple Developer account.
2. Run `npx eas-cli login`, then `npx eas-cli init`. This adds a project ID to `app.json`.
3. In a fork, replace the Apple team ID `9ZW3R444U6` wherever it appears in this repository. In `eas.json`, set `submit.production.ios.ascAppId` to the app's Apple ID, a number under App Information in App Store Connect.
4. Run `npx eas-cli build --platform ios --auto-submit`. Sign in to Apple when asked, and let Expo create the signing certificate and the App Store Connect API key. It stores both for later builds.
5. Commit and push `app.json` and `eas.json`.
6. Create an [Expo access token](https://expo.dev/settings/access-tokens) and save it as a repository secret named `EXPO_TOKEN` (Settings > Secrets and variables > Actions).

Until `EXPO_TOKEN` exists, the iOS step is skipped.

## Station list

`core/stationList.ts` has the Bay Area's rail stations: BART, Muni Metro, streetcars and cable cars, Caltrain, VTA and other trains. It also has the ferry terminals. Bus stops are not in it.

`.github/workflows/stations.yml` makes the list again each Monday, with about 6 requests to Transitland that the server's limit does not count. If it changed, it commits the new one to `main` and runs CI, which updates the server, the website and TestFlight. It stops with an error, and so an issue, if an agency has lost a fifth of its stations, which is more likely a broken feed. To make it yourself, run `TRANSITLAND_API_KEY=... node scripts/stations.ts`, with `--force` if so many really are gone.

In between, when Transitland no longer knows a station in the list, Poppy looks up the stops nearby instead. The server's `/status` lists such stations under `gone`. Copies of the app with an older list still get the right stops from the server.

## Protecting `main`

Everything on `main` is published, so it should only take pull requests that pass the checks. To set up:

1. So that the station list can still update itself, make a key with `ssh-keygen -t ed25519 -N '' -C stations -f stations-key`. Add `stations-key.pub` under Settings > Deploy keys, with write access, and the contents of `stations-key` as a repository secret named `STATIONS_DEPLOY_KEY`. Then delete both files.
2. Under Settings > Rules > Rulesets, add a branch ruleset for the default branch. Add "Deploy keys" to its bypass list. Turn on "Restrict deletions", "Block force pushes", "Require a pull request before merging" (with 0 approvals if you work alone, because you cannot approve your own) and "Require status checks to pass", with `check` and `widget`.
3. Under Settings > Actions > General, require approval for all external contributors, so that nobody new can run workflows unseen.

Pull requests from forks get no secrets. People with write access could read them through a branch, so give that only to those you trust with the deployments.

## Live times without waiting

With an `API_KEY_511`, the server gets 511's live times for the whole Bay Area every 60 seconds, while it has had visitors in the last day. It is published with the timetables of all stops for the next 10 days, which `scripts/timetables.ts` makes. It also has a list of all bus stops. So it answers without asking anyone. `/status` says how old the live times are, as `feedAgeSeconds`.

`.github/workflows/server.yml` makes the timetables again each day and publishes the server. When 511 fails, or an agency has just changed its timetable, or without that key, the server asks Transitland for times.

## New York City Subway

The server gets the subway's live times from the MTA, which needs no key. It asks when someone is near a station and the times it has are older than 45 seconds. `worker/subwayList.ts` has the stations of the subway, PATH and AirTrain Newark, so nobody has to wait for Transitland to find them. `node scripts/subway.ts` makes that list, each Monday along with the other one.

The feeds have no scheduled times. Those come from Transitland, and so do all times when the MTA's feeds fail. PATH and AirTrain Newark always do.

## Screenshots

`store/` has the screenshots to upload to App Store Connect, in the two iPhone sizes it asks for. To take them again, run "Screenshots" from the Actions tab. It builds the app, opens it near 16th and Mission in simulators, adds the widget to the Home Screen, and opens a pull request with the new images, including the one in the README. On a branch other than `main`, it commits them to that branch instead.

It takes about 20 minutes. The images show real departures, so run it on a weekday during the day. It uses a few of the server's monthly requests.

To set up, allow GitHub Actions to create pull requests under Settings > Actions > General. It uses the `STATIONS_DEPLOY_KEY` from Protecting `main`, so that the checks run on its pull request.

`store/shots/` drives the simulators. It adds the widget by tapping through iOS's own screens, so a new iOS version can break it. If a run fails, its `debug` files show the screen at each step.

## Monitoring

`.github/workflows/live.yml` checks four times a day that the server gives upcoming departures, and live ones for New York's subway, and that the website loads. On the 1st of each month it also sends a fresh build to TestFlight, where builds expire after 90 days. In a fork, change the addresses in it.

`.github/workflows/quota.yml` asks the server once a day whether it has reached the monthly limit. If so, it opens an issue assigned to the repository's owner, once a month, and closes it when requests are available again. In a fork, change the address in it. The live check may fail then too, because the server has no new departures to give.

When the live check, the quota check, the station list, the daily server update or CI on `main` fails, `alert.yml` opens an issue assigned to the repository's owner, which GitHub emails to them. It closes the issue once the workflow passes again. To test this, run "Live check" from the Actions tab with "Fail on purpose" ticked.

## Making the widget faster

**Times, on your computer.** `npm run bench` runs the server's code with nothing cached, at 8 places in San Francisco, as the medium widget does for light rail. It needs `TRANSITLAND_API_KEY` in `.env`.

1. Run `npm run bench -- --record` once. It keeps Transitland's answers and how long they took, for about 40 requests.
2. Change the code and run `npm run bench`. It replays them, so it costs nothing and only your change makes a difference.
3. Confirm with `npm run bench -- --live`, for about 40 requests.

`worker/bench.ts` lists the other options, such as `--mode bus`.

`npm run bench -- --live --feed` times the server as it is with an `API_KEY_511`. For that, unzip 511's [timetables](https://api.511.org/transit/datafeeds?operator_id=RG) and run `node scripts/timetables.ts <that folder> worker/timetables`.

**Everything, on an iPhone.** Only debug builds (`npx expo run:ios --device`) show how long the last load took, at the bottom of the widget:

```
wait 0.06 loc 1.80 net 0.91 = 2.77s med 2.60/5
```

That is the seconds from the press until iOS started the load, to find the location, and to hear from the server, then the total, and the median of the last 5 presses of that kind. Drawing it afterwards is not counted. It stays for a minute, even if iOS loads the widget again.

- To time finding the location afresh, hold the widget, choose Edit Widget and turn on Ignore known location. `loc` then says `newloc`. If it is 3 seconds, it gave up and used the last known one. The simulator finds its location at once, so this needs a real iPhone.
- `(cached)` means that the server already had the times. It keeps them for 45 seconds, so wait that long between tries.
- Turn on WidgetKit Developer Mode in Settings > Developer, so that iOS does not limit refreshes.
