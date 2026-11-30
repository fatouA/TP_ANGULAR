/** Audio track metadata returned by the API. */
export type TrackVisibility = 'private' | 'public';

export const TRACK_STYLES = [
  'Afrobeats',
  'Amapiano',
  'Afro-house',
  'Soukous',
  'Makossa',
  'Mbalax',
  'Coupé-Décalé',
  'Highlife',
  'Autre',
] as const;

export interface TrackUploadMetadata {
  style: string;
  country: string;
  visibility: TrackVisibility;
}

export interface Track {
  id: string;
  title: string;
  style: string;
  country: string | null;
  visibility: TrackVisibility;
  originalName: string;
  mimeType: string;
  size: number;
  coverMimeType?: string | null;
  isFavorite?: boolean;
  createdAt: string;
}
