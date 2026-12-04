import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const config = parse(
  readFileSync(new URL('../app-config.yaml', import.meta.url), 'utf8'),
);

test('T-CNV-APP-1 the dev app does not load the Random Joke widget, which calls a third-party API', () => {
  const entry = config.app.extensions.find(
    e => typeof e === 'object' && 'home-page-widget:home/random-joke' in e,
  );
  assert.ok(entry, 'the widget is listed');
  assert.equal(entry['home-page-widget:home/random-joke'], false);
});
