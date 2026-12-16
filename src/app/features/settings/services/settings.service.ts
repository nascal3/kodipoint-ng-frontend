import {inject, Injectable, signal, computed} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {environment} from '../../../../environments/environment';
import {Observable, tap} from 'rxjs';
import {
  UserProfileResponse,
  UpdateProfileRequest,
  ChangePasswordRequest,
  OrganizationResponse,
  UpdateOrganizationRequest,
} from '../models/settings.interface';

@Injectable({
  providedIn: 'root',
})
export class SettingsService {
  private readonly http = inject(HttpClient);

  constructor() {
  }

  private readonly apiUrl = environment.apiUrl;
  readonly userProfile = signal<UserProfileResponse | null>(null);
  readonly organization = signal<OrganizationResponse | null>(null);
  readonly showNotificationCount = computed(() => {
    const user = this.userProfile();
    if (!user) {
      return 0;
    }

    const invalidPhoneNumber = !user?.phone || user.phone.trim() === '';
    const invalidAddress = !user?.address || user.address.trim() === '';

    if (invalidPhoneNumber && invalidAddress) {
      return 2;
    } else if (invalidPhoneNumber || invalidAddress) {
      return 1;
    } else {
      return 0;
    }
  });

  loadUserProfile(): Observable<UserProfileResponse> {
    return this.http.get<UserProfileResponse>(`${this.apiUrl}/users/me`).pipe(
      tap((user) => this.userProfile.set(user)),
    );
  }

  updateProfile(data: UpdateProfileRequest): Observable<UserProfileResponse> {
    return this.http.patch<UserProfileResponse>(`${this.apiUrl}/users/me`, data);
  }

  changePassword(data: ChangePasswordRequest): Observable<UserProfileResponse> {
    return this.http.post<UserProfileResponse>(`${this.apiUrl}/users/me/change-password`, data);
  }

  loadCurrentOrganization(): Observable<OrganizationResponse> {
    return this.http.get<OrganizationResponse>(`${this.apiUrl}/organizations/current`).pipe(
      tap((org) => this.organization.set(org)),
    );
  }

  updateCurrentOrganization(data: UpdateOrganizationRequest): Observable<OrganizationResponse> {
    return this.http.patch<OrganizationResponse>(`${this.apiUrl}/organizations/current`, data).pipe(
      tap((org) => this.organization.set(org)),
    );
  }
}
