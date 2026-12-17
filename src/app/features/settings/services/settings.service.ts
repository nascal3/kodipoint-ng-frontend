import {inject, Injectable, signal, computed} from '@angular/core';
import {HttpClient, HttpParams} from '@angular/common/http';
import {environment} from '../../../../environments/environment';
import {Observable, tap} from 'rxjs';
import {
  UserProfileResponse,
  UpdateProfileRequest,
  ChangePasswordRequest,
  OrganizationResponse,
  OrganizationMembersResponse,
  OrganizationPermissionsResponse,
  CreateOrganizationMemberRequest,
  CreateOrganizationMemberResponse,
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

  getOrganizationMembers(
    search: string,
    page: number = 1,
    limit: number = 10,
  ): Observable<OrganizationMembersResponse> {
    let params = new HttpParams().set('page', page).set('limit', limit);
    const query = search.trim();
    if (query) {
      params = params.set('search', query);
    }

    return this.http.get<OrganizationMembersResponse>(`${this.apiUrl}/organizations/members`, { params });
  }

  createOrganizationMember(data: CreateOrganizationMemberRequest): Observable<CreateOrganizationMemberResponse> {
    return this.http.post<CreateOrganizationMemberResponse>(`${this.apiUrl}/organizations/members`, data);
  }

  getOrganizationPermissions(): Observable<OrganizationPermissionsResponse> {
    return this.http.get<OrganizationPermissionsResponse>(`${this.apiUrl}/organizations/permissions`);
  }

  updateOrganizationMemberPermissions(memberId: string, permissions: string[]): Observable<unknown> {
    return this.http.patch<unknown>(`${this.apiUrl}/organizations/members/${memberId}/permissions`, { permissions });
  }

  updateOrganizationMemberStatus(memberId: string, status: 'ACTIVE' | 'INACTIVE'): Observable<unknown> {
    return this.http.patch<unknown>(`${this.apiUrl}/organizations/members/${memberId}/status`, { status });
  }

  deleteOrganizationMember(memberId: string): Observable<unknown> {
    return this.http.delete<unknown>(`${this.apiUrl}/organizations/members/${memberId}`);
  }
}
