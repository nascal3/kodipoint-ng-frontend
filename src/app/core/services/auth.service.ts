import {inject, Injectable} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';
import {
  SignupRequest,
  SignupResponse,
  LoginRequest,
  LoginResponse,
  SelectOrganizationRequest,
  SelectOrganizationResponse
} from '../models/auth.interface';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = environment.apiUrl;

  signup(data: SignupRequest): Observable<SignupResponse> {
    return this.http.post<SignupResponse>(`${this.apiUrl}/auth/register`, data);
  }

  signin(data: LoginRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/auth/login`, data);
  }

  selectOrganization(data: SelectOrganizationRequest): Observable<SelectOrganizationResponse> {
    return this.http.post<SelectOrganizationResponse>(`${this.apiUrl}/auth/select-organization`, data);
  }

  googleLogin(): void {
    window.location.href = `${this.apiUrl}/auth/google`;
  }
}
