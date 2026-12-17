import { Component, inject, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthTokenService } from '@app/core/services/auth-token.service';
import { UserService } from '@app/core/services/user.service';
import { EligibleOrganization, User } from '@app/core/models/auth.interface';

interface OrganizationSelectionState {
  selectionToken: string;
  organizations: EligibleOrganization[];
  user: User;
}

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  template: '',
})
export class AuthCallbackComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authTokenService = inject(AuthTokenService);
  private readonly userService = inject(UserService);
  private isNewUser = false;

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      const requiresOrganizationSelection = params['requiresOrganizationSelection'] === 'true';
      const accessToken = params['accessToken'] as string;
      const userData = params['user'] as string;

      if (requiresOrganizationSelection) {
        this.handleOrganizationSelection(params);
        return;
      }

      if (accessToken) {
        this.authTokenService.setToken(accessToken);
      }

      if (userData) {
        try {
          const user = JSON.parse(userData);
          this.isNewUser = user.newUser;
          this.userService.setUser(user);
        } catch {
          console.error('Failed to parse user data from callback');
        }
      }

      if (accessToken || userData) {
        if (this.isNewUser) {
          void this.router.navigate(['/settings']);
        } else {
          void this.router.navigate(['/dashboard']);
        }
      } else {
        void this.router.navigate(['/login']);
      }
    });
  }

  private handleOrganizationSelection(params: Record<string, unknown>): void {
    const selectionToken = params['selectionToken'] as string | undefined;
    const organizationsData = params['organizations'] as string | undefined;
    const userData = params['user'] as string | undefined;

    if (!selectionToken || !organizationsData) {
      void this.router.navigate(['/login']);
      return;
    }

    try {
      const organizations = JSON.parse(organizationsData) as EligibleOrganization[];
      const user = userData ? (JSON.parse(userData) as User) : null;

      if (user) {
        this.userService.setUser(user);
      }

      const state: OrganizationSelectionState = {
        selectionToken,
        organizations,
        user: user as User,
      };

      void this.router.navigate(['/organization-select'], { state });
    } catch {
      console.error('Failed to parse organization selection data from callback');
      void this.router.navigate(['/login']);
    }
  }
}
