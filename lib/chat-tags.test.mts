import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeTag, parseIconMarker } from "./chat-tags.ts";

test("penanda lengkap dibuang, tag diparsing", () => {
  const r = parseIconMarker("[[ikon: kafe, mobile]]\n\nHalo, selamat datang.");
  assert.equal(r.matched, true);
  assert.deepEqual(r.keys, ["kafe", "mobile"]);
  assert.equal(r.text, "Halo, selamat datang.");
});

test("penanda belum tertutup disembunyikan (tengah streaming)", () => {
  const r = parseIconMarker("[[ikon: kaf");
  assert.equal(r.pending, true);
  assert.equal(r.text, "");
  assert.deepEqual(r.keys, []);
});

test("teks biasa tanpa penanda tidak berubah", () => {
  const r = parseIconMarker("Halo, apa kabar?");
  assert.equal(r.matched, false);
  assert.equal(r.text, "Halo, apa kabar?");
});

test("tag duplikat & lebih dari tiga dipangkas", () => {
  const r = parseIconMarker("[[ikon: kafe, kafe, web, mobile, ai]]");
  assert.deepEqual(r.keys, ["kafe", "web", "mobile"]);
});

test("normalisasi tag menyamakan spasi/strip", () => {
  assert.equal(normalizeTag("  Coffee Shop "), "coffee_shop");
  assert.equal(normalizeTag("E-commerce"), "e_commerce");
});
