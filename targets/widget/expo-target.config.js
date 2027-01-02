/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'PoppyWidget',
  displayName: 'Poppy',
  bundleIdentifier: '.departures', // not ".widget", which legacy-ios has: Apple ignores case
  deploymentTarget: '17.0', // the refresh button needs it
  frameworks: ['SwiftUI', 'WidgetKit', 'AppIntents', 'CoreLocation'],
  colors: { $widgetBackground: config.backgroundColor, $accent: '#FA8205' },
  images: {
    lightRail: '../../assets/tram.png',
    subway: '../../assets/subway.png',
    train: '../../assets/train.png',
    bus: '../../assets/bus.png',
    ferry: '../../assets/ferry.png',
  },
  entitlements: {
    // To read what the app shares. Not an App Group, because Expo can only register
    // those during a build that someone starts by hand and signs in to Apple for.
    'keychain-access-groups': config.ios.entitlements['keychain-access-groups'],
  },
});
