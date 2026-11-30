import test from "node:test";
import assert from "node:assert/strict";
import {
  canAccessTrack,
  canDownloadTrack,
  canFavoriteTrack,
  isTrackVisibility,
} from "../src/track-access.js";

test("le propriétaire peut accéder à ses pistes privées", () => {
  assert.equal(
    canAccessTrack({ ownerId: "owner-1", visibility: "private" }, "owner-1"),
    true,
  );
});

test("une piste publique est accessible aux autres utilisateurs connectés", () => {
  assert.equal(
    canAccessTrack({ ownerId: "owner-1", visibility: "public" }, "viewer-1"),
    true,
  );
});

test("une piste privée reste inaccessible aux autres utilisateurs", () => {
  assert.equal(
    canAccessTrack({ ownerId: "owner-1", visibility: "private" }, "viewer-1"),
    false,
  );
});

test("seul le propriétaire peut télécharger une piste, même si elle est publique", () => {
  const publicTrack = { ownerId: "owner-1", visibility: "public" };
  assert.equal(canDownloadTrack(publicTrack, "owner-1"), true);
  assert.equal(canDownloadTrack(publicTrack, "viewer-1"), false);
});

test("seules les pistes publiques peuvent être ajoutées aux favoris", () => {
  assert.equal(canFavoriteTrack({ visibility: "public" }), true);
  assert.equal(canFavoriteTrack({ visibility: "private" }), false);
  assert.equal(canFavoriteTrack({}), false);
});

test("seules les visibilités privée et publique sont acceptées", () => {
  assert.equal(isTrackVisibility("private"), true);
  assert.equal(isTrackVisibility("public"), true);
  assert.equal(isTrackVisibility("friends"), false);
});
