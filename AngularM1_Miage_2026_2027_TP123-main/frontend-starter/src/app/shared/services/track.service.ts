import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Page } from '../models/page.model';
import { Track, TrackUploadMetadata, TrackVisibility } from '../models/track.model';

/** Encapsulates all HTTP operations for backing tracks. */
@Injectable({ providedIn: 'root' })
export class TrackService {
  private readonly http = inject(HttpClient);

  list(page = 1, limit = 5, search = '', visibility: TrackVisibility | '' = '') {
    return this.http.get<Page<Track>>('/api/tracks', {
      params: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(visibility ? { visibility } : {}),
      },
    });
  }

  listPublic(page = 1, limit = 5, search = '', style = '') {
    return this.http.get<Page<Track>>('/api/tracks/public', {
      params: {
        page,
        limit,
        ...(search ? { search } : {}),
        ...(style ? { style } : {}),
      },
    });
  }

  listFavorites(page = 1, limit = 5) {
    return this.http.get<Page<Track>>('/api/tracks/favorites', {
      params: { page, limit },
    });
  }

  setFavorite(id: string, favorite: boolean) {
    const url = `/api/tracks/${id}/favorite`;
    return favorite
      ? this.http.put<{ favorite: boolean }>(url, {})
      : this.http.delete<{ favorite: boolean }>(url);
  }

  setVisibility(id: string, visibility: TrackVisibility) {
    return this.http.patch<Track>(`/api/tracks/${id}/visibility`, { visibility });
  }

  upload(file: File, title: string, metadata: TrackUploadMetadata, cover?: File) {
    const body = new FormData();
    body.append('audio', file);
    body.append('title', title);
    body.append('style', metadata.style);
    body.append('visibility', metadata.visibility);
    if (metadata.country) body.append('country', metadata.country);
    if (cover) body.append('cover', cover);
    return this.http.post<Track>('/api/tracks', body, {
      observe: 'events',
      reportProgress: true,
    });
  }

  audio(id: string) {
    return this.http.get(`/api/tracks/${id}/audio`, {
      responseType: 'blob',
    });
  }

  download(id: string) {
    return this.http.get(`/api/tracks/${id}/download`, {
      responseType: 'blob',
    });
  }

  cover(id: string) {
    return this.http.get(`/api/tracks/${id}/cover`, {
      responseType: 'blob',
    });
  }

  remove(id: string) {
    return this.http.delete<void>(`/api/tracks/${id}`);
  }
}
