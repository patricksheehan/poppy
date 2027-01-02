# Contributing to Poppy

Thank you for helping. Poppy shows when the next ride leaves from the stops nearest you. It does not plan trips, so ideas for that are out of scope.

## Issues

[Open an issue](https://github.com/patricksheehan/poppy/issues/new/choose) for a bug or an idea. Issues are public, so leave out personal details, such as your address. Report security problems [privately](SECURITY.md).

Small fixes can go straight to a pull request. For anything larger, open an issue first, so that you don't spend time on something that doesn't fit. [Good first issues](https://github.com/patricksheehan/poppy/labels/good%20first%20issue) and [help wanted](https://github.com/patricksheehan/poppy/labels/help%20wanted) are good places to start. An Android widget and drivers for other LED displays would be especially welcome.

## Running it

You need Node 22.18 or later. Fork the repository, clone your fork, then run:

```bash
npm install
EXPO_PUBLIC_DEMO=1 npx expo start
```

This uses made-up departures, so it needs no key. Press `w` to open it in a browser, or scan the QR code with your phone. Please use it when you can: without it, the app uses Poppy's own server, whose monthly requests everyone shares.

The LED sign runs without hardware: `node sign/main.ts sign/examples/bart.json --preview`. See [its README](sign/README.md). [Deployment](docs/deployment.md) covers the server, and how to time the iOS widget.

## Before you open a pull request

Run the checks:

```bash
npm ci --prefix worker
npm test
npm run typecheck
npm run typecheck --prefix worker
```

- Keep each pull request to one change, and add a test when you change how `core/` or `worker/` behaves.
- Keep the app, the iOS widget and the website alike. A change to the look usually belongs in `public/` too.
- If the app uses data in a new way, say so in the pull request, because `public/privacy.html` has to change with it.
- Comments and the documentation describe how things are now. Reasons and history go in `CHANGELOG.md`.
- Add screenshots when you change how something looks.
- AI tools are fine, but read, understand and test what you send.

A maintainer may have to approve the checks before they run. Every merge to `main` is published to the server and the website, and to TestFlight when the app changed.

## License

By opening a pull request, you confirm that you have the right to contribute the work, and you license it under the [GNU GPL v3](LICENSE) with Poppy's [app store exception](APP-STORE-EXCEPTION.md). You keep your copyright. The exception is there because app stores' terms can conflict with the GPL.

Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).
