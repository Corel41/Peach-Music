// Config plugin, two Android crashes seen in Sentry (23/12):
//  - TransactionTooLargeException (REACT-NATIVE-34): on leaving the app Android saves the state of every view and the
//    app is killed when that passes 1 MB, which a long playlist does. React Native never restores it (MainActivity
//    starts with super.onCreate(null)), so it is dropped from what is saved.
//  - OutOfMemoryError (9D, 5M, 4Q, 4Y, 38 ...): the heap stops at 192-256 MB. largeHeap asks for the bigger limit.
// Applied at `expo prebuild` (CI), so it ships with the next native build; nothing changes for JS / OTA updates.
const { withAndroidManifest, withMainActivity, AndroidConfig } = require('expo/config-plugins');

const MARK = '// ZYX: do not save the view tree';
const CODE = `
  ${MARK}
  override fun onSaveInstanceState(outState: android.os.Bundle) {
    super.onSaveInstanceState(outState)
    outState.remove("android:viewHierarchyState")
  }
`;

module.exports = function withAndroidMemory(config) {
  config = withAndroidManifest(config, (cfg) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults).$['android:largeHeap'] = 'true';
    return cfg;
  });
  return withMainActivity(config, (cfg) => {
    const m = cfg.modResults;
    if (m.language !== 'kt') throw new Error('[withAndroidMemory] MainActivity is not Kotlin');
    if (m.contents.includes(MARK)) return cfg;
    const at = m.contents.lastIndexOf('}');
    if (at < 0 || /onSaveInstanceState/.test(m.contents)) throw new Error('[withAndroidMemory] MainActivity has changed, check this plugin');
    m.contents = m.contents.slice(0, at) + CODE + m.contents.slice(at);
    return cfg;
  });
};
