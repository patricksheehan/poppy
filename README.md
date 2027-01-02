# Poppy

Poppy is the transit app for locals. It shows when the next light rail, subway, train, bus or ferry leaves from the stops nearest you. It will **not** tell you how to get where you're going.

<img src="docs/app.png" height="480" alt="App showing the nearest light rail, subway, train and bus stops with minutes to each departure"/>

For iOS, with a Home Screen widget, Android and the [web](https://poppytransit.app). There is also an [LED sign](sign/README.md) for your window.

## Run it

You need Node 22.18 or later.

```bash
npm install
npx expo start
```

Scan the QR code with your phone. The widget needs a Mac with Xcode 27: `npx expo run:ios`.

To run your own server, website or TestFlight builds, see [Deployment](docs/deployment.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GNU GPL v3](LICENSE), with an [exception](APP-STORE-EXCEPTION.md) for app stores. The icons have their own licenses, in `assets/`.
