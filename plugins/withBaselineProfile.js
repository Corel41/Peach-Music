// Config plugin: a Baseline Profile (23/12). It tells Android which code to translate to machine code when the app is
// installed; without it that code is interpreted until the phone compiles it on its own, which can take days, and
// scrolling and opening screens lose more frames until then. ZYX's own code is JavaScript (Hermes, already compiled to
// bytecode) and gains nothing here: these are the native parts that work on every frame.
// AGP turns the rules into assets/dexopt/baseline.prof, R8 rewrites the names. Applied at `expo prebuild` (CI).
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGES = [
  'com/facebook/react', // React Native: views, layout, events
  'com/facebook/yoga',
  'expo/modules', // Expo modules: images, blur, audio, storage
  'com/swmansion', // Reanimated, worklets, gestures, audio engine
  'com/reactnative/skia',
  'com/horcrux/svg',
  'com/bumptech/glide', // decodes the covers for expo-image
  'eightbitlab/com/blurview', // the live blur under the dock
];

module.exports = function withBaselineProfile(config) {
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'baseline-prof.txt');
      fs.writeFileSync(file, PACKAGES.map((p) => `HSPL${p}/**->**(**)**`).join('\n') + '\n');
      return cfg;
    },
  ]);
};
