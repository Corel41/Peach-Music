import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { durationBucket, normalizeText, recordingKey } from "../src/identity.ts";

const vectors = JSON.parse(
  readFileSync(new URL("../../shared/recording_key_vectors.json", import.meta.url), "utf8"),
) as {
  vectors: Array<{
    name: string;
    input: {
      title: string;
      artistName: string;
      durationMs: number | null;
      version?: "original" | "remix" | "live" | "remaster" | "edit" | "acoustic";
      externalId?: string;
    };
    expected: string;
  }>;
};

test("recordingKey matches every shared test vector", () => {
  for (const vector of vectors.vectors) {
    assert.equal(recordingKey(vector.input), vector.expected, vector.name);
  }
});

test("recordingKey ignores official audio noise and a 900 ms duration difference", () => {
  const a = recordingKey({ title: "Tumaini", artistName: "Sauti Band", durationMs: 200_000 });
  const b = recordingKey({ title: "TUMAINI (Official Audio)", artistName: "Sauti Band", durationMs: 200_900 });
  assert.equal(a, b);
  assert.equal(a, "ba2c3c8d47b96273e90e4834498111f37d8999ed439b89968f48d6b6cc906866");
});

test("recordingKey differs for a live version and for a different duration", () => {
  const original = recordingKey({ title: "Tumaini", artistName: "Sauti Band", durationMs: 200_000 });
  const live = recordingKey({ title: "Tumaini", artistName: "Sauti Band", durationMs: 200_000, version: "live" });
  const longer = recordingKey({ title: "Tumaini", artistName: "Sauti Band", durationMs: 240_000 });
  assert.notEqual(original, live);
  assert.notEqual(original, longer);
});

test("externalId never changes the key", () => {
  const a = recordingKey({ title: "Tumaini", artistName: "Sauti Band", durationMs: 200_000 });
  const b = recordingKey({
    title: "Tumaini",
    artistName: "Sauti Band",
    durationMs: 200_000,
    externalId: "audius:abc123",
  });
  assert.equal(a, b);
});

test("recordingKey is stable across calls", () => {
  const input = { title: "Tumaini", artistName: "Sauti Band", durationMs: 200_000 };
  assert.equal(recordingKey(input), recordingKey(input));
});

test("durationBucket rounds to the nearest 2 seconds", () => {
  assert.equal(durationBucket(200_000), "200s");
  assert.equal(durationBucket(200_900), "200s");
  assert.equal(durationBucket(201_100), "202s");
  assert.equal(durationBucket(0), "0s");
});

test("normalizeText lowercases, strips diacritics, noise tags and punctuation", () => {
  assert.equal(normalizeText("Café"), "cafe");
  assert.equal(normalizeText("  Sauti   Band "), "sauti band");
  assert.equal(normalizeText("Tumaini (Official Audio)"), "tumaini");
  assert.equal(normalizeText("Tumaini (Lyrics)"), "tumaini");
  assert.equal(normalizeText("Tumaini (HD)"), "tumaini");
  assert.equal(normalizeText("Tumaini - Official Video"), "tumaini");
  assert.equal(normalizeText("Song (feat. A.B.)"), "song feat a b");
  assert.equal(normalizeText("Song (Live)"), "song live");
  assert.match(normalizeText("Hello, World!"), /^hello world$/);
});
