/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'PoppyWidget',
  displayName: 'Poppy',
  bundleIdentifier: '.widget',
  deploymentTarget: '17.0', // the refresh button needs it
  frameworks: ['SwiftUI', 'WidgetKit', 'AppIntents', 'CoreLocation'],
  colors: { $widgetBackground: config.backgroundColor, $accent: '#FA8205' },
  entitlements: {
    'com.apple.security.application-groups':
      config.ios.entitlements['com.apple.security.application-groups'],
  },
});
