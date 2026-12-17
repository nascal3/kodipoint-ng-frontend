import { Injectable, inject } from '@angular/core';
import { PermissionsService } from './permissions.service';

@Injectable({
  providedIn: 'root'
})
export class AuthTokenService {
  private readonly TOKEN_KEY = 'access_token';
  private readonly permissionsService = inject(PermissionsService);

  constructor() {}

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  setToken(token: string): void {
    localStorage.setItem(this.TOKEN_KEY, token);
    this.permissionsService.resetPermissions();
  }

  removeToken(): void {
    localStorage.removeItem(this.TOKEN_KEY);
    this.permissionsService.resetPermissions();
  }

  hasToken(): boolean {
    return !!this.getToken();
  }
}
