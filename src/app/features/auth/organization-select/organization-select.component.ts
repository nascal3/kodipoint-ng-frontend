import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthTokenService } from '@app/core/services/auth-token.service';
import { AuthService } from '@app/core/services/auth.service';
import { UserService } from '@app/core/services/user.service';
import { InvoiceService } from '@app/features/invoice/services/invoice.service';
import { EligibleOrganization, User } from '@app/core/models/auth.interface';
import { MATERIAL_MODULES } from '@app/shared/material.imports';

interface OrganizationSelectionState {
  selectionToken?: string;
  organizations?: EligibleOrganization[];
  user?: User;
}

@Component({
  selector: 'app-organization-select',
  standalone: true,
  imports: [
    MATERIAL_MODULES,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './organization-select.component.html',
  styleUrl: './organization-select.component.scss',
})
export class OrganizationSelectComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly authTokenService = inject(AuthTokenService);
  private readonly userService = inject(UserService);
  private readonly invoiceService = inject(InvoiceService);

  private readonly selectionState =
    (history.state as OrganizationSelectionState | null) ?? {};

  readonly organizations = signal<EligibleOrganization[]>(
    this.selectionState.organizations ?? [],
  );
  readonly userEmail = signal(this.selectionState.user?.email ?? '');
  readonly selectedOrganizationId = signal<string | null>(null);
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');

  private readonly selectionToken = this.selectionState.selectionToken ?? '';

  constructor() {
    if (!this.selectionToken || this.organizations().length === 0) {
      void this.router.navigate(['/login']);
    }
  }

  selectOrganization(organization: EligibleOrganization): void {
    this.selectedOrganizationId.set(organization.id);
    this.errorMessage.set('');
  }

  continue(): void {
    const organizationId = this.selectedOrganizationId();

    if (!organizationId || !this.selectionToken || this.isSubmitting()) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    this.authService
      .selectOrganization({
        selectionToken: this.selectionToken,
        organizationId,
      })
      .subscribe({
        next: (response) => {
          this.invoiceService.clearInvoices();

          if (response.user) {
            this.userService.setUser(response.user);
          }

          this.authTokenService.setToken(response.accessToken);
          void this.router.navigate(['/dashboard']);
        },
        error: (error: unknown) => {
          this.errorMessage.set(this.getErrorMessage(error));
          this.isSubmitting.set(false);
        },
      });
  }

  private getErrorMessage(error: unknown): string {
    if (
      error instanceof HttpErrorResponse &&
      typeof error.error === 'object' &&
      error.error !== null
    ) {
      const response = error.error as { message?: unknown; details?: unknown };
      if (typeof response.message === 'string') {
        return response.message;
      }
      if (typeof response.details === 'string') {
        return response.details;
      }
    }

    return 'Unable to select the organization. Please try again.';
  }
}
