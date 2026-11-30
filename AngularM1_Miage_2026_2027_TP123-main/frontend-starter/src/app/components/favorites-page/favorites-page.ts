import { Component, inject, OnDestroy, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { Track } from '../../shared/models/track.model';
import { TrackService } from '../../shared/services/track.service';

@Component({
  imports: [RouterLink, MatSnackBarModule],
  templateUrl: './favorites-page.html',
  styleUrl: './favorites-page.css',
})
export class FavoritesPageComponent implements OnDestroy {
  private readonly service = inject(TrackService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly pageSize = 5;
  private requestId = 0;
  private audioRequestId = 0;

  readonly tracks = signal<Track[]>([]);
  readonly coverUrls = signal<Record<string, string>>({});
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly coverError = signal(false);
  readonly favoriteError = signal('');
  readonly removingTrackId = signal('');
  readonly audioUrl = signal('');
  readonly currentTrack = signal<Track | null>(null);
  readonly audioLoading = signal(false);
  readonly audioError = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    this.coverError.set(false);
    this.service.listFavorites(this.page(), this.pageSize).subscribe({
      next: (response) => {
        if (requestId !== this.requestId) return;
        this.clearCoverUrls();
        this.tracks.set(response.items);
        this.pages.set(response.pages);
        this.loading.set(false);
        for (const track of response.items) {
          if (track.coverMimeType) this.loadCover(track, requestId);
        }
      },
      error: (error: unknown) => {
        if (requestId !== this.requestId) return;
        this.error.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : 'Impossible de charger vos favoris. Réessayez.',
        );
        this.loading.set(false);
      },
    });
  }

  go(page: number): void {
    if (this.loading() || page < 1 || page > this.pages() || page === this.page()) return;
    this.page.set(page);
    this.load();
  }

  removeFavorite(track: Track): void {
    if (this.removingTrackId()) return;
    this.favoriteError.set('');
    this.removingTrackId.set(track.id);
    this.service.setFavorite(track.id, false).subscribe({
      next: () => {
        this.removingTrackId.set('');
        this.snackBar.open(
          `Le son « ${track.title} » a été retiré avec succès des favoris.`,
          'Fermer',
          { duration: 5000, politeness: 'polite' },
        );
        if (this.tracks().length === 1 && this.page() > 1) {
          this.page.update((page) => page - 1);
        }
        this.load();
      },
      error: (error: unknown) => {
        this.removingTrackId.set('');
        this.favoriteError.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : error instanceof HttpErrorResponse && error.status === 404
              ? 'La route des favoris est introuvable. Redémarre le backend puis réessaie.'
            : 'Impossible de retirer ce favori. Réessayez.',
        );
      },
    });
  }

  play(track: Track): void {
    const requestId = ++this.audioRequestId;
    this.audioLoading.set(true);
    this.audioError.set('');
    this.service.audio(track.id).subscribe({
      next: (blob) => {
        if (requestId !== this.audioRequestId) return;
        const previousUrl = this.audioUrl();
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        this.audioUrl.set(URL.createObjectURL(blob));
        this.currentTrack.set(track);
        this.audioLoading.set(false);
      },
      error: (error: unknown) => {
        if (requestId !== this.audioRequestId) return;
        this.audioLoading.set(false);
        this.audioError.set(
          error instanceof HttpErrorResponse && error.status === 0
            ? 'Impossible de joindre le serveur pour récupérer ce son.'
            : 'Impossible de récupérer ce son. Vérifiez votre connexion et réessayez.',
        );
      },
    });
  }

  onAudioError(): void {
    this.audioError.set(
      'Le navigateur n’a pas pu lire ce fichier audio. Il est peut-être endommagé ou dans un format incompatible.',
    );
  }

  private loadCover(track: Track, requestId: number): void {
    this.service.cover(track.id).subscribe({
      next: (blob) => {
        const objectUrl = URL.createObjectURL(blob);
        if (requestId !== this.requestId) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        this.coverUrls.update((urls) => ({ ...urls, [track.id]: objectUrl }));
      },
      error: () => {
        if (requestId === this.requestId) this.coverError.set(true);
      },
    });
  }

  private clearCoverUrls(): void {
    for (const url of Object.values(this.coverUrls())) URL.revokeObjectURL(url);
    this.coverUrls.set({});
  }

  ngOnDestroy(): void {
    this.audioRequestId++;
    this.requestId++;
    const audioUrl = this.audioUrl();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    this.clearCoverUrls();
  }
}
