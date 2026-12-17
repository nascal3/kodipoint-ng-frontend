import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface MyPermissionsResponse {
  isOwner: boolean;
  permissions: string[];
}

@Injectable({
  providedIn: 'root',
})
export class PermissionsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;
  private readonly permissionsSignal = signal<string[] | null>(null);
  private loadRequest$: Observable<MyPermissionsResponse> | null = null;

  readonly permissions = this.permissionsSignal.asReadonly();
  readonly canWriteProperties = computed(() => {
    const permissions = this.permissionsSignal();
    return permissions === null || permissions.includes('properties:write');
  });

  loadPermissions(): Observable<MyPermissionsResponse> {
    if (!this.loadRequest$) {
      this.loadRequest$ = this.http
        .get<MyPermissionsResponse>(`${this.apiUrl}/organizations/members/me`)
        .pipe(
          tap((response) => this.permissionsSignal.set(response.permissions ?? [])),
          finalize(() => {
            this.loadRequest$ = null;
          }),
          shareReplay(1),
        );
    }
    return this.loadRequest$;
  }

  resetPermissions(): void {
    this.loadRequest$ = null;
    this.permissionsSignal.set(null);
  }

  hasPermission(permission: string): boolean {
    const permissions = this.permissionsSignal();
    return permissions === null || permissions.includes(permission);
  }
}
