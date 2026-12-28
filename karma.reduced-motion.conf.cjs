/**
 * Karma for `npm run test:reduced-motion`, the whole unit suite on a page
 * that answers `(prefers-reduced-motion: reduce)`, as a machine with Reduce
 * Motion on answers it. Given `--karma-config`, the Angular builder starts
 * from nothing, so this is a copy of its built-in configuration
 * (`getBuiltInKarmaConfig` in @angular/build's
 * src/builders/karma/karma-config.js) with two differences. One browser
 * stands in place of its launchers: ChromeHeadless started with
 * `--force-prefers-reduced-motion`, which turns the media feature on for
 * `matchMedia` and for every `@media` rule alike. And `reporters` leaves
 * `kjhtml` out, as `angular.json`'s test options do for every run: the
 * builder hands its own `reporters` to Karma over this file's, so the list
 * here only says what a run gets. The reporter's plugin stays loaded, for a
 * run that asks for `--reporters=progress,kjhtml`. Local only, like
 * `test:forced-colors`: CI runs `test:ci`, whose page answers
 * `no-preference`.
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
    browsers: ['ChromeHeadlessReducedMotion'],
    customLaunchers: {
      ChromeHeadlessReducedMotion: {
        base: 'ChromeHeadless',
        flags: ['--force-prefers-reduced-motion'],
      },
    },
    restartOnFileChange: true,
  });
};
