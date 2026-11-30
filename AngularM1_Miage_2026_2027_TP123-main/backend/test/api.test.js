import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { Track } from "../src/models/Track.js";
import { Favorite } from "../src/models/Favorite.js";

let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test("health sans dépendre de MongoDB", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, "ok");
});

test("schémas Mongoose et relation", () => {
  const u = new User({
    name: "Test",
    email: "TEST@example.com",
    password: "12345678",
  });

  assert.equal(u.email, "test@example.com");
  const t = new Track({
    ownerId: new mongoose.Types.ObjectId(),
    title: "Blues",
    style: "Afrobeats",
    country: "Ghana",
    originalName: "b.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
    coverStoredName: "x.webp",
    coverMimeType: "image/webp",
    coverSize: 64,
  });
  
  assert.equal(t.title, "Blues");
  assert.equal(t.style, "Afrobeats");
  assert.equal(t.country, "Ghana");
  assert.equal(t.visibility, "private");
  assert.equal(Track.schema.path("ownerId").options.ref, "User");
  assert.equal(Favorite.schema.path("userId").options.ref, "User");
  assert.equal(Favorite.schema.path("trackId").options.ref, "Track");
  assert.ok(
    Favorite.schema.indexes().some(([fields, options]) =>
      fields.userId === 1 && fields.trackId === 1 && options.unique,
    ),
  );
  assert.equal(t.toPublic().coverMimeType, "image/webp");
  assert.equal(t.toPublic().style, "Afrobeats");
  assert.equal(t.toPublic().country, "Ghana");
  assert.equal(t.toPublic().visibility, "private");
  assert.equal(Object.hasOwn(t.toPublic(), "coverStoredName"), false);
});

test("les nouvelles routes publiques exigent une authentification", async () => {
  const listing = await fetch(`${base}/api/tracks/public`);
  assert.equal(listing.status, 401);

  const visibility = await fetch(`${base}/api/tracks/any/visibility`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visibility: "public" }),
  });
  assert.equal(visibility.status, 401);
});

test("les routes de favoris exigent une authentification", async () => {
  const listing = await fetch(`${base}/api/tracks/favorites`);
  assert.equal(listing.status, 401);

  const add = await fetch(`${base}/api/tracks/any/favorite`, { method: "PUT" });
  assert.equal(add.status, 401);

  const remove = await fetch(`${base}/api/tracks/any/favorite`, { method: "DELETE" });
  assert.equal(remove.status, 401);
});

test("la route de téléchargement exige une authentification", async () => {
  const response = await fetch(`${base}/api/tracks/any/download`);
  assert.equal(response.status, 401);
});

test("la route de couverture exige une authentification", async () => {
  const response = await fetch(`${base}/api/tracks/any/cover`);
  assert.equal(response.status, 401);
});
