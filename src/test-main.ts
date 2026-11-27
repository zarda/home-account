/**
 * Copies the virtual test-bed init in node_modules/@angular/build/src/builders/karma/application_builder.js.
 * Naming a test `main` replaces that init, so a gate holds this copy to it: `npm run test-main:check`
 * (scripts/check-test-main.mjs) compares the two statement by statement and fails when an upgrade changes
 * the builder's side. It allows three differences and nothing else: the jasmine configuration below,
 * standing before the test-bed init; the page guard's import, whose hooks put the page back between specs;
 * and leaving out the builder's `import '@angular/localize/init'` while the test polyfills load it.
 */
import { NgModule, provideZoneChangeDetection } from '@angular/core';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import './app/core/services/testing/page-guard';

jasmine.getEnv().configure({ failSpecWithNoExpectations: true });

@NgModule({ providers: [provideZoneChangeDetection()] })
export class TestModule {}

getTestBed().initTestEnvironment([BrowserTestingModule, TestModule], platformBrowserTesting(), {
  errorOnUnknownElements: true,
  errorOnUnknownProperties: true,
});
