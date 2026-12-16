import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { EMPTY, catchError, finalize } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import {
  CreateOrganizationMemberRequest,
  CreateOrganizationMemberResponse,
  OrganizationMember,
  OrganizationPermission,
} from '../../../models/settings.interface';
import { SettingsService } from '../../../services/settings.service';
import { groupOrganizationPermissions } from '../permission-groups';

const DEFAULT_PERMISSIONS = ['properties:read', 'tenants:read', 'reports:read'];

@Component({
  selector: 'app-add-organization-member-modal',
  standalone: true,
  imports: [...MATERIAL_MODULES, MatDialogModule, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './add-organization-member-modal.component.html',
  styleUrl: './add-organization-member-modal.component.scss',
})
export class AddOrganizationMemberModalComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly settingsService = inject(SettingsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<AddOrganizationMemberModalComponent, boolean>);

  readonly step = signal<1 | 2>(1);
  readonly userMode = signal<'new' | 'existing'>('new');
  readonly defaultPermissions = DEFAULT_PERMISSIONS;
  readonly member = signal<OrganizationMember | null>(null);
  readonly permissions = signal<OrganizationPermission[]>([]);
  readonly selectedPermissions = signal<string[]>([...DEFAULT_PERMISSIONS]);
  readonly permissionSearch = signal('');
  readonly permissionToAdd = signal('');
  readonly isCreating = signal(false);
  readonly isLoadingPermissions = signal(false);
  readonly hasPermissionError = signal(false);
  readonly isSaving = signal(false);
  readonly passwordVisible = signal(false);
  readonly selectedCount = computed(() => this.selectedPermissions().length);
  readonly hasPermissionChanges = computed(() => {
    const selected = this.selectedPermissions();
    return selected.length !== DEFAULT_PERMISSIONS.length || selected.some((permission) => !DEFAULT_PERMISSIONS.includes(permission));
  });
  readonly filteredGroups = computed(() => {
    const allPermissions = this.permissions();
    const query = this.permissionSearch().trim().toLowerCase();
    return groupOrganizationPermissions(allPermissions)
      .map((group) => ({
        ...group,
        permissions: group.permissions.filter(
          (permission) =>
            !query ||
            permission.key.toLowerCase().includes(query) ||
            permission.description.toLowerCase().includes(query),
        ),
      }))
      .filter((group) => group.permissions.length > 0);
  });

  readonly detailsForm = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.pattern(/^\+\d[\d\s-]{6,17}$/)]],
    firstName: ['', [Validators.required, Validators.pattern(/\S/)]],
    lastName: ['', [Validators.required, Validators.pattern(/\S/)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    address: [''],
  });

  setUserMode(mode: string): void {
    if (mode !== 'new' && mode !== 'existing') {
      return;
    }

    this.userMode.set(mode);
    const { firstName, lastName, password, phone } = this.detailsForm.controls;
    if (mode === 'new') {
      firstName.setValidators([Validators.required, Validators.pattern(/\S/)]);
      lastName.setValidators([Validators.required, Validators.pattern(/\S/)]);
      password.setValidators([Validators.required, Validators.minLength(8)]);
      phone.setValidators([Validators.required, Validators.pattern(/^\+\d[\d\s-]{6,17}$/)]);
    } else {
      firstName.clearValidators();
      lastName.clearValidators();
      password.clearValidators();
      phone.clearValidators();
    }
    firstName.updateValueAndValidity();
    lastName.updateValueAndValidity();
    password.updateValueAndValidity();
    phone.updateValueAndValidity();
  }

  continueFromDetails(): void {
    if (this.member()) {
      this.step.set(2);
      return;
    }
    if (this.isCreating()) {
      return;
    }
    if (this.detailsForm.invalid) {
      this.detailsForm.markAllAsTouched();
      return;
    }

    const value = this.detailsForm.getRawValue();
    const request: CreateOrganizationMemberRequest = {
      email: value.email.trim(),
      permissions: [...DEFAULT_PERMISSIONS],
      ...(value.phone.trim() ? { phone: value.phone.trim() } : {}),
    };
    if (this.userMode() === 'new') {
      request.firstName = value.firstName.trim();
      request.lastName = value.lastName.trim();
      request.password = value.password;
      request.phone = value.phone.trim();
      request.address = value.address.trim();
    }

    this.isCreating.set(true);
    this.settingsService
      .createOrganizationMember(request)
      .pipe(
        catchError((error: unknown) => {
          this.snackbarService.error(this.errorMessage(error, 'Failed to add organization member.'));
          return EMPTY;
        }),
        finalize(() => this.isCreating.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => this.onMemberCreated(response));
  }

  backToDetails(): void {
    this.step.set(1);
  }

  close(): void {
    this.dialogRef.close(Boolean(this.member()));
  }

  memberName(): string {
    const member = this.member();
    if (!member) {
      return '';
    }
    return `${member.user.firstName} ${member.user.lastName}`.trim() || member.user.email;
  }

  memberInitials(): string {
    const member = this.member();
    if (!member) {
      return '';
    }
    const initials = `${member.user.firstName.charAt(0)}${member.user.lastName.charAt(0)}`.toUpperCase();
    return initials || member.user.email.charAt(0).toUpperCase();
  }

  onPermissionSearch(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.permissionSearch.set(event.target.value);
    }
  }

  isAssigned(permission: string): boolean {
    return this.selectedPermissions().includes(permission);
  }

  togglePermission(permission: string, checked: boolean): void {
    this.selectedPermissions.update((current) =>
      checked
        ? current.includes(permission)
          ? current
          : [...current, permission]
        : current.filter((item) => item !== permission),
    );
  }

  removePermission(permission: string): void {
    this.togglePermission(permission, false);
  }

  selectAll(): void {
    this.selectedPermissions.set(this.permissions().map((permission) => permission.key));
  }

  resetToDefaults(): void {
    this.selectedPermissions.set([...DEFAULT_PERMISSIONS]);
  }

  addPermission(): void {
    const permission = this.permissionToAdd();
    if (!permission || this.isAssigned(permission)) {
      return;
    }
    this.togglePermission(permission, true);
    this.permissionToAdd.set('');
  }

  loadPermissions(): void {
    this.isLoadingPermissions.set(true);
    this.hasPermissionError.set(false);
    this.settingsService
      .getOrganizationPermissions()
      .pipe(
        catchError((error: unknown) => {
          this.hasPermissionError.set(true);
          this.snackbarService.error(this.errorMessage(error, 'Failed to load organization permissions.'));
          return EMPTY;
        }),
        finalize(() => this.isLoadingPermissions.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        if (!response || !Array.isArray(response.permissions)) {
          this.hasPermissionError.set(true);
          this.snackbarService.error('The permissions response is missing permission data.');
          return;
        }
        this.permissions.set(response.permissions);
      });
  }

  saveAndFinish(): void {
    const member = this.member();
    if (!member || this.isSaving() || this.isLoadingPermissions() || this.hasPermissionError()) {
      return;
    }
    if (!this.hasPermissionChanges()) {
      this.finish();
      return;
    }

    this.isSaving.set(true);
    this.settingsService
      .updateOrganizationMemberPermissions(member.id, [...this.selectedPermissions()])
      .pipe(
        catchError((error: unknown) => {
          this.snackbarService.error(this.errorMessage(error, 'Failed to save member permissions.'));
          return EMPTY;
        }),
        finalize(() => this.isSaving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.finish());
  }

  keepDefaults(): void {
    this.finish();
  }

  private onMemberCreated(response: CreateOrganizationMemberResponse): void {
    if (!response || typeof response !== 'object') {
      this.snackbarService.error('The member was created, but the server returned an invalid response.');
      this.dialogRef.close(true);
      return;
    }

    const member = 'data' in response ? response.data : response;
    if (!member || typeof member.id !== 'string' || !member.id) {
      this.snackbarService.error('The member was created, but the server response did not include a member ID.');
      this.dialogRef.close(true);
      return;
    }

    this.member.set(member);
    this.detailsForm.disable();
    this.step.set(2);
    this.loadPermissions();
  }

  private finish(): void {
    this.snackbarService.success('Organization member added.');
    this.dialogRef.close(true);
  }

  private errorMessage(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
      ? error.error.message
      : fallback;
  }
}
