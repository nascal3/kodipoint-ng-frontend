import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  FormGroupDirective,
  NgForm,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { finalize } from 'rxjs';
import parsePhoneNumber from 'libphonenumber-js/max';
import { ErrorStateMatcher, MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { PermissionsService } from '@app/core/services/permissions.service';
import { SettingsService } from '../../services/settings.service';
import {
  OrganizationResponse,
  UpdateOrganizationRequest,
} from '../../models/settings.interface';

class AgencyErrorStateMatcher implements ErrorStateMatcher {
  isErrorState(
    control: AbstractControl | null,
    form: FormGroupDirective | NgForm | null,
  ): boolean {
    const isSubmitted = form?.submitted ?? false;
    return !!control && control.invalid && (control.dirty || control.touched || isSubmitted);
  }
}

function billingPhoneValidator(control: AbstractControl): { phoneNumber: true } | null {
  const phone = String(control.value ?? '').trim();
  if (!phone) {
    return null;
  }
  const parsed = parsePhoneNumber(phone, { extract: false });
  return parsed?.isValid() ? null : { phoneNumber: true };
}

@Component({
  selector: 'app-agency-settings',
  standalone: true,
  imports: [...MATERIAL_MODULES, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agency-settings.component.html',
  styleUrl: './agency-settings.component.scss',
})
export class AgencySettingsComponent implements OnInit {
  private readonly settingsService = inject(SettingsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly permissionsService = inject(PermissionsService);

  readonly organization = signal<OrganizationResponse | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly submitted = signal(false);
  readonly phoneValue = signal('');
  readonly errorStateMatcher = new AgencyErrorStateMatcher();

  readonly statusLabel = computed(() => {
    const status = this.organization()?.status?.trim();
    if (!status) {
      return 'Active';
    }
    return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
  });

  readonly isInactive = computed(() => {
    const status = this.organization()?.status?.trim().toUpperCase();
    return !!status && status !== 'ACTIVE';
  });

  readonly canManageOrganizations = computed(() =>
    this.permissionsService.hasPermission('organizations:manage'),
  );

  readonly agencyForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    officeAddress: new FormControl('', {
      nonNullable: true,
    }),
    billingEmail: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    billingPhone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, billingPhoneValidator],
    }),
    billingAddress: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  private readonly organizationFormAccess = effect(() => {
    if (this.canManageOrganizations()) {
      this.agencyForm.enable({ emitEvent: false });
    } else {
      this.agencyForm.disable({ emitEvent: false });
    }
  });

  ngOnInit(): void {
    this.permissionsService.loadPermissions().subscribe({
      error: (error) => console.error('Failed to load permissions:', error),
    });
    this.agencyForm.controls.billingPhone.valueChanges.subscribe((value) => {
      this.phoneValue.set(value);
    });
    if (!this.settingsService.userProfile()) {
      this.settingsService.loadUserProfile().subscribe({
        error: () => {},
      });
    }
    this.loadOrganization();
  }

  private loadOrganization(): void {
    this.isLoading.set(true);
    this.settingsService
      .loadCurrentOrganization()
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (org: OrganizationResponse) => {
          this.organization.set(org);
          this.patchForm(org);
        },
        error: (error: unknown) => {
          const message =
            error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
              ? error.error.message
              : 'Failed to load organization details.';
          this.snackbarService.error(message);
        },
      });
  }

  private patchForm(org: OrganizationResponse): void {
    const phone = org.billingPhone ?? '';
    this.agencyForm.patchValue({
      name: org.name ?? '',
      officeAddress: org.officeAddress ?? '',
      billingEmail: org.billingEmail ?? '',
      billingPhone: phone,
      billingAddress: org.billingAddress ?? '',
    });
    this.phoneValue.set(phone);
    this.agencyForm.markAsPristine();
    this.agencyForm.markAsUntouched();
    this.submitted.set(false);
  }

  saveOrganization(): void {
    this.submitted.set(true);
    this.agencyForm.markAllAsTouched();

    if (this.agencyForm.invalid || this.isSaving() || this.isLoading()) {
      return;
    }

    const raw = this.agencyForm.getRawValue();
    const payload: UpdateOrganizationRequest = {
      name: raw.name.trim(),
      officeAddress: raw.officeAddress.trim(),
      billingPhone: raw.billingPhone.trim(),
      billingEmail: raw.billingEmail.trim(),
      billingAddress: raw.billingAddress.trim(),
    };

    this.isSaving.set(true);
    this.settingsService
      .updateCurrentOrganization(payload)
      .pipe(finalize(() => this.isSaving.set(false)))
      .subscribe({
        next: (updatedOrg: OrganizationResponse) => {
          this.organization.set(updatedOrg);
          this.patchForm(updatedOrg);
          this.snackbarService.success('Organization details updated successfully.');
        },
        error: (error: unknown) => {
          const message =
            error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
              ? error.error.message
              : 'Failed to save organization details. Please try again.';
          this.snackbarService.error(message);
        },
      });
  }

  resetForm(): void {
    const current = this.organization();
    if (current) {
      this.patchForm(current);
      return;
    }

    this.agencyForm.reset({
      name: '',
      officeAddress: '',
      billingEmail: '',
      billingPhone: '',
      billingAddress: '',
    });
    this.phoneValue.set('');
    this.agencyForm.markAsPristine();
    this.agencyForm.markAsUntouched();
    this.submitted.set(false);
  }

  onAddNewOrganization(): void {
    this.snackbarService.open('Creating additional organizations is coming soon.');
  }

  showError(control: AbstractControl): boolean {
    return control.invalid && (control.dirty || control.touched || this.submitted());
  }
}
