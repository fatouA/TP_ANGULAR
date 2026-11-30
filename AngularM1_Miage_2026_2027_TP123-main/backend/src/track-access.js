export function canAccessTrack(track, userId) {
  return String(track.ownerId) === String(userId) || track.visibility === "public";
}

export function canDownloadTrack(track, userId) {
  return String(track.ownerId) === String(userId);
}

export function canFavoriteTrack(track) {
  return track.visibility === "public";
}

export function isTrackVisibility(value) {
  return value === "private" || value === "public";
}
