import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { EMPTY, catchError, finalize } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { PermissionsService } from '@app/core/services/permissions.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { OrganizationMember, OrganizationPermission } from '../../../models/settings.interface';
import { SettingsService } from '../../../services/settings.service';
import { groupOrganizationPermissions } from '../permission-groups';

@Component({
  selector: 'app-member-permissions-modal',
  standalone: true,
  imports: [...MATERIAL_MODULES, MatDialogModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-permissions-modal.component.html',
  styleUrl: './member-permissions-modal.component.scss',
})
export class MemberPermissionsModalComponent implements OnInit {
  readonly data = inject<{ member: OrganizationMember }>(MAT_DIALOG_DATA);
  private readonly settingsService = inject(SettingsService);
  private readonly permissionsService = inject(PermissionsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<MemberPermissionsModalComponent, string[]>);

  readonly permissions = signal<OrganizationPermission[]>([]);
  readonly selectedPermissions = signal<string[]>([...this.data.member.permissions]);
  readonly search = signal('');
  readonly permissionToAdd = signal('');
  readonly isLoading = signal(true);
  readonly hasError = signal(false);
  readonly isSaving = signal(false);
  readonly canManageMembers = computed(() => this.permissionsService.hasPermission('members:manage'));
  readonly selectedCount = computed(() => this.selectedPermissions().length);
  readonly hasChanges = computed(() => {
    const current = this.selectedPermissions();
    const initial = this.data.member.permissions;
    return current.length !== initial.length || current.some((permission) => !initial.includes(permission));
  });
  readonly filteredGroups = computed(() => {
    const allPermissions = this.permissions();
    const query = this.search().trim().toLowerCase();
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

  ngOnInit(): void {
    this.loadPermissions();
  }

  memberName(): string {
    return `${this.data.member.user.firstName} ${this.data.member.user.lastName}`.trim();
  }

  memberInitials(): string {
    return `${this.data.member.user.firstName.charAt(0)}${this.data.member.user.lastName.charAt(0)}`.toUpperCase();
  }

  onSearchInput(event: Event): void {
    const input = event.target;
    if (input instanceof HTMLInputElement) {
      this.search.set(input.value);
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

  clearAll(): void {
    this.selectedPermissions.set([]);
  }

  addPermission(): void {
    const permission = this.permissionToAdd();
    if (!permission || this.isAssigned(permission)) {
      return;
    }

    this.togglePermission(permission, true);
    this.permissionToAdd.set('');
  }

  save(): void {
    if (this.isSaving() || this.isLoading() || this.hasError() || !this.hasChanges()) {
      return;
    }

    const selected = [...this.selectedPermissions()];
    this.isSaving.set(true);
    this.settingsService
      .updateOrganizationMemberPermissions(this.data.member.id, selected)
      .pipe(
        catchError((error: unknown) => {
          this.isSaving.set(false);
          this.snackbarService.error(this.errorMessage(error, 'Failed to save member permissions.'));
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.isSaving.set(false);
        this.snackbarService.success('Member permissions saved.');
        this.dialogRef.close(selected);
      });
  }

  loadPermissions(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    this.settingsService
      .getOrganizationPermissions()
      .pipe(
        catchError((error: unknown) => {
          this.hasError.set(true);
          this.snackbarService.error(this.errorMessage(error, 'Failed to load organization permissions.'));
          return EMPTY;
        }),
        finalize(() => this.isLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        if (!response || !Array.isArray(response.permissions)) {
          this.hasError.set(true);
          this.snackbarService.error('The permissions response is missing permission data.');
          return;
        }

        this.permissions.set(response.permissions);
      });
  }

  private errorMessage(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
      ? error.error.message
      : fallback;
  }
}
