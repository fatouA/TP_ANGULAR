import { Component, inject, OnDestroy, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TRACK_STYLES, Track } from '../../shared/models/track.model';
import { TrackService } from '../../shared/services/track.service';

@Component({
  imports: [ReactiveFormsModule, MatSnackBarModule],
  templateUrl: './discover-page.html',
  styleUrl: './discover-page.css',
})
export class DiscoverPageComponent implements OnDestroy {
  private readonly service = inject(TrackService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly pageSize = 5;
  private requestId = 0;
  private audioRequestId = 0;
  private activeSearch = '';
  private activeStyle = '';

  readonly tracks = signal<Track[]>([]);
  readonly coverUrls = signal<Record<string, string>>({});
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly coverError = signal(false);
  readonly searchTitle = new FormControl('', { nonNullable: true });
  readonly styleFilter = new FormControl('', { nonNullable: true });
  readonly appliedSearch = signal('');
  readonly appliedStyle = signal('');
  readonly featuredStyles = TRACK_STYLES.filter((style) => style !== 'Autre');
  readonly audioUrl = signal('');
  readonly currentTrack = signal<Track | null>(null);
  readonly audioLoading = signal(false);
  readonly audioError = signal('');
  readonly favoriteError = signal('');
  readonly favoriteUpdatingIds = signal<Set<string>>(new Set());

  constructor() {
    this.load();
  }

  load(): void {
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    this.coverError.set(false);
    this.service.listPublic(
      this.page(),
      this.pageSize,
      this.activeSearch,
      this.activeStyle,
    ).subscribe({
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
            : 'Impossible de charger les pistes publiques. Réessayez.',
        );
        this.loading.set(false);
      },
    });
  }

  searchTracks(): void {
    const search = this.searchTitle.value.trim();
    const style = this.styleFilter.value.trim();
    if (search === this.activeSearch && style === this.activeStyle && this.page() === 1) return;
    this.activeSearch = search;
    this.activeStyle = style;
    this.appliedSearch.set(search);
    this.appliedStyle.set(style);
    this.page.set(1);
    this.load();
  }

  clearSearch(): void {
    this.searchTitle.setValue('');
    this.styleFilter.setValue('');
    if (!this.activeSearch && !this.activeStyle && this.page() === 1) return;
    this.activeSearch = '';
    this.activeStyle = '';
    this.appliedSearch.set('');
    this.appliedStyle.set('');
    this.page.set(1);
    this.load();
  }

  go(page: number): void {
    if (this.loading() || page < 1 || page > this.pages() || page === this.page()) return;
    this.page.set(page);
    this.load();
  }

  chooseStyle(style: string): void {
    this.styleFilter.setValue(this.activeStyle === style ? '' : style);
    this.searchTracks();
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

  isFavoriteUpdating(trackId: string): boolean {
    return this.favoriteUpdatingIds().has(trackId);
  }

  toggleFavorite(track: Track): void {
    if (this.isFavoriteUpdating(track.id)) return;

    const favorite = track.isFavorite !== true;
    this.favoriteError.set('');
    this.favoriteUpdatingIds.update((ids) => new Set(ids).add(track.id));
    this.service.setFavorite(track.id, favorite).subscribe({
      next: () => {
        this.tracks.update((tracks) =>
          tracks.map((item) => item.id === track.id ? { ...item, isFavorite: favorite } : item),
        );
        const message = favorite
          ? `Le son « ${track.title} » a été ajouté avec succès aux favoris.`
          : `Le son « ${track.title} » a été retiré avec succès des favoris.`;
        this.snackBar.open(message, 'Fermer', { duration: 5000, politeness: 'polite' });
        this.favoriteUpdatingIds.update((ids) => {
          const next = new Set(ids);
          next.delete(track.id);
          return next;
        });
      },
      error: (error: unknown) => {
        this.favoriteUpdatingIds.update((ids) => {
          const next = new Set(ids);
          next.delete(track.id);
          return next;
        });
        this.favoriteError.set(
          error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
            ? error.error.message
            : error instanceof HttpErrorResponse && error.status === 404
              ? 'La route des favoris est introuvable. Redémarre le backend puis réessaie.'
            : 'Impossible de modifier ce favori. Réessayez.',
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

  formatSize(size: number): string {
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} Ko`;
    return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
  }

  ngOnDestroy(): void {
    this.audioRequestId++;
    this.requestId++;
    const audioUrl = this.audioUrl();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    this.clearCoverUrls();
  }
}
