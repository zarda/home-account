/**
 * Karma for `npm run test:forced-colors`, the specs that read the page in
 * forced colours (`*.forced-colors.spec.ts`). Given `--karma-config`, the
 * Angular builder starts from nothing, so this is a copy of its built-in
 * configuration (`getBuiltInKarmaConfig` in @angular/build's
 * src/builders/karma/karma-config.js) with two differences. One browser
 * stands in place of its launchers: ChromeHeadless started with
 * `--force-high-contrast`, which turns `(forced-colors: active)` on in
 * ChromeHeadless on macOS (so does `--blink-settings=inForcedColors=true`);
 * `--force-prefers-contrast` and `--enable-features=ForcedColors` turn
 * nothing on. And `reporters` leaves `kjhtml` out, as `angular.json`'s test
 * options do for every run: the builder hands its own `reporters` to Karma
 * over this file's, so the list here only says what a run gets. The
 * reporter's plugin stays loaded, for a run that asks for
 * `--reporters=progress,kjhtml`. Local only, like `test:ios`: `test:ci`
 * leaves these specs out.
 */
const path = require('node:path');

module.exports = config => {
  config.set({
    basePath: '',
    frameworks: ['jasmine'],
    plugins: ['karma-jasmine', 'karma-chrome-launcher', 'karma-jasmine-html-reporter', 'karma-coverage'].map(
      plugin => require(plugin)
    ),
    jasmineHtmlReporter: {
      suppressAll: true,
    },
    coverageReporter: {
      dir: path.join(__dirname, 'coverage', 'home-account'),
      subdir: '.',
      reporters: [{ type: 'html' }, { type: 'text-summary' }],
    },
    reporters: ['progress'],
    browsers: ['ChromeHeadlessForcedColors'],
    customLaunchers: {
      ChromeHeadlessForcedColors: {
        base: 'ChromeHeadless',
        flags: ['--force-high-contrast'],
      },
    },
    restartOnFileChange: true,
  });
};
