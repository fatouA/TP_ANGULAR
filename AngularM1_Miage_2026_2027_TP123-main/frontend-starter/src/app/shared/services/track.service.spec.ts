import { HttpEvent, HttpEventType, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { Track } from '../models/track.model';
import { AuthService } from './auth.service';
import { TrackService } from './track.service';

describe('TrackService and authInterceptor', () => {
  let service: TrackService;
  let httpTesting: HttpTestingController;

  const track: Track = {
    id: 'track-1',
    title: 'Blues',
    style: 'Afrobeats',
    country: 'Ghana',
    visibility: 'private',
    originalName: 'blues.mp3',
    mimeType: 'audio/mpeg',
    size: 1024,
    createdAt: '2026-10-29T10:00:00.000Z',
  };

  beforeEach(() => {
    localStorage.removeItem('gpc_token');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(TrackService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.removeItem('gpc_token');
  });

  it('sends pagination and search parameters when listing tracks', () => {
    let responseCount = 0;
    service.list(2, 5, 'blues').subscribe((response) => {
      responseCount = response.items.length;
    });

    const request = httpTesting.expectOne('/api/tracks?page=2&limit=5&search=blues');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('limit')).toBe('5');
    expect(request.request.params.get('search')).toBe('blues');
    request.flush({ items: [track], page: 2, limit: 5, total: 6, pages: 2 });
    expect(responseCount).toBe(1);
  });

  it('sends the visibility filter when listing the owner library', () => {
    service.list(1, 5, '', 'private').subscribe();

    const request = httpTesting.expectOne('/api/tracks?page=1&limit=5&visibility=private');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('visibility')).toBe('private');
    request.flush({ items: [], page: 1, limit: 5, total: 0, pages: 1 });
  });

  it('lists public tracks by title and style', () => {
    let responseCount = 0;
    service.listPublic(2, 5, 'dance', 'Afrobeats').subscribe((response) => {
      responseCount = response.items.length;
    });

    const request = httpTesting.expectOne(
      '/api/tracks/public?page=2&limit=5&search=dance&style=Afrobeats',
    );
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('limit')).toBe('5');
    expect(request.request.params.get('search')).toBe('dance');
    expect(request.request.params.get('style')).toBe('Afrobeats');
    request.flush({ items: [track], page: 2, limit: 5, total: 1, pages: 1 });
    expect(responseCount).toBe(1);
  });

  it('lists the signed-in user favorites with pagination', () => {
    let responseCount = 0;
    service.listFavorites(2, 5).subscribe((response) => {
      responseCount = response.items.length;
    });

    const request = httpTesting.expectOne('/api/tracks/favorites?page=2&limit=5');
    expect(request.request.method).toBe('GET');
    request.flush({ items: [track], page: 2, limit: 5, total: 6, pages: 2 });
    expect(responseCount).toBe(1);
  });

  it('adds and removes a track from favorites', () => {
    service.setFavorite(track.id, true).subscribe();
    const addRequest = httpTesting.expectOne('/api/tracks/track-1/favorite');
    expect(addRequest.request.method).toBe('PUT');
    addRequest.flush({ favorite: true });

    service.setFavorite(track.id, false).subscribe();
    const removeRequest = httpTesting.expectOne('/api/tracks/track-1/favorite');
    expect(removeRequest.request.method).toBe('DELETE');
    removeRequest.flush({ favorite: false });
  });

  it('changes visibility through the authenticated owner endpoint', () => {
    let updatedTrack: Track | undefined;
    service.setVisibility(track.id, 'public').subscribe((response) => {
      updatedTrack = response;
    });

    const request = httpTesting.expectOne('/api/tracks/track-1/visibility');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ visibility: 'public' });
    request.flush({ ...track, visibility: 'public' });
    expect(updatedTrack?.visibility).toBe('public');
  });

  it('deletes a track with DELETE /api/tracks/:id', () => {
    let completed = false;
    service.remove(track.id).subscribe(() => {
      completed = true;
    });

    const request = httpTesting.expectOne('/api/tracks/track-1');
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBe(true);
  });

  it('downloads a track as a Blob from the owner-only endpoint', () => {
    let downloadedBlob: Blob | undefined;
    service.download(track.id).subscribe((blob) => {
      downloadedBlob = blob;
    });

    const request = httpTesting.expectOne('/api/tracks/track-1/download');
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    const audio = new Blob(['audio'], { type: 'audio/mpeg' });
    request.flush(audio);
    expect(downloadedBlob).toBe(audio);
  });

  it('adds the bearer token to protected API requests', () => {
    TestBed.inject(AuthService).token.set('test-token');
    service.list().subscribe();

    const request = httpTesting.expectOne('/api/tracks?page=1&limit=5');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush({ items: [], page: 1, limit: 5, total: 0, pages: 1 });
  });

  it('requests upload progress and forwards progress and response events', () => {
    const file = new File(['audio'], 'blues.mp3', { type: 'audio/mpeg' });
    const events: HttpEvent<Track>[] = [];
    service.upload(file, 'Blues', {
      style: 'Afrobeats',
      country: 'Ghana',
      visibility: 'private',
    }).subscribe((event) => events.push(event));

    const request = httpTesting.expectOne('/api/tracks');
    expect(request.request.method).toBe('POST');
    expect(request.request.reportProgress).toBe(true);
    expect(request.request.body).toBeInstanceOf(FormData);
    if (!(request.request.body instanceof FormData)) {
      throw new Error('Expected the upload body to be FormData.');
    }
    expect(request.request.body.get('audio')).toBe(file);
    expect(request.request.body.get('title')).toBe('Blues');
    expect(request.request.body.get('style')).toBe('Afrobeats');
    expect(request.request.body.get('country')).toBe('Ghana');
    expect(request.request.body.get('visibility')).toBe('private');

    request.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    request.flush(track);
    expect(events.map((event) => event.type)).toEqual([
      HttpEventType.Sent,
      HttpEventType.UploadProgress,
      HttpEventType.Response,
    ]);
    expect(events[1]).toMatchObject({ loaded: 50, total: 100 });
  });
});
