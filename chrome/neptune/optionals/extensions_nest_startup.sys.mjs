/* Process-scoped startup for the approved profile launcher. No AutoConfig. */
let compiled;
let watching = false;
import { setTimeout } from 'resource://gre/modules/Timer.sys.mjs';
const observer = {
  observe(window, topic) {
    if (topic === 'quit-application') { stop(); return; }
    if (window.location.href === 'chrome://browser/content/browser.xhtml') {
      compiled.executeInGlobal(window);
    }
  },
};

export async function start() {
  if (watching) return;
  compiled = await ChromeUtils.compileScript(
    'resource://lucidfox-approved-nest/neptune/optionals/extensions_nest.uc.js'
  );
  Services.obs.addObserver(observer, 'browser-delayed-startup-finished');
  Services.obs.addObserver(observer, 'quit-application');
  watching = true;
  for (const window of Services.wm.getEnumerator('navigator:browser')) {
    if (window.gBrowserInit?.delayedStartupFinished) {
      compiled.executeInGlobal(window);
    }
  }
}

export function stop() {
  if (!watching) return;
  Services.obs.removeObserver(observer, 'browser-delayed-startup-finished');
  Services.obs.removeObserver(observer, 'quit-application');
  watching = false;
  for (const window of Services.wm.getEnumerator('navigator:browser')) {
    window.LucidExtensionsNest?.destroy();
  }
  compiled = null;
}

export function finishStartup(oldPort, environmentKeys) {
  if (oldPort === null) Services.prefs.clearUserPref('marionette.port');
  else Services.prefs.setIntPref('marionette.port', oldPort);
  const { RecommendedPreferences } = ChromeUtils.importESModule('chrome://remote/content/shared/RecommendedPreferences.sys.mjs');
  RecommendedPreferences.resetForTesting();
  for (const key of environmentKeys) Services.env.set(key, '');
  Services.prefs.savePrefFile(null);
  // The process module owns this timer, so closing a browser window cannot
  // cancel shutdown of the temporary startup connection.
  setTimeout(() => ChromeUtils.importESModule('chrome://remote/content/components/Marionette.sys.mjs').Marionette.uninit(), 300);
  return {
    defaultOverrides: RecommendedPreferences.alteredPrefs.size,
    environmentCleared: environmentKeys.every(key => !Services.env.exists(key)),
    portRestored: oldPort === null ? !Services.prefs.prefHasUserValue('marionette.port') : Services.prefs.getIntPref('marionette.port') === oldPort,
  };
}
