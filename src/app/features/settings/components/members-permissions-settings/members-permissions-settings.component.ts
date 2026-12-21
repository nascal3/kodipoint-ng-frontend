import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { PageEvent } from '@angular/material/paginator';
import { MatSlideToggleChange } from '@angular/material/slide-toggle';
import { EMPTY, Subject, catchError, finalize, switchMap, timer } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { PermissionsService } from '@app/core/services/permissions.service';
import { UserService } from '@app/core/services/user.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { OrganizationMember, OrganizationMembersResponse } from '../../models/settings.interface';
import { SettingsService } from '../../services/settings.service';
import { MemberPermissionsModalComponent } from './member-permissions-modal/member-permissions-modal.component';
import { AddOrganizationMemberModalComponent } from './add-organization-member-modal/add-organization-member-modal.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '@app/shared/components/confirm-dialog/confirm-dialog.component';

interface MembersQuery {
  search: string;
  page: number;
  limit: number;
  debounce: boolean;
}

@Component({
  selector: 'app-members-permissions-settings',
  standalone: true,
  imports: [...MATERIAL_MODULES, DatePipe, NgClass],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members-permissions-settings.component.html',
  styleUrl: './members-permissions-settings.component.scss',
})
export class MembersPermissionsSettingsComponent implements OnInit {
  private readonly settingsService = inject(SettingsService);
  private readonly permissionsService = inject(PermissionsService);
  private readonly userService = inject(UserService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new Subject<MembersQuery>();

  readonly search = signal('');
  readonly members = signal<OrganizationMember[]>([]);
  readonly displayedColumns = computed(() => {
    const columns = ['member', 'phone', 'createdAt', 'status', 'permissions'];
    return this.canManageMembers() ? [...columns, 'remove'] : columns;
  });
  readonly removingMemberId = signal<string | null>(null);
  readonly updatingMemberId = signal<string | null>(null);
  readonly isLoading = signal(false);
  readonly hasError = signal(false);
  readonly canManageMembers = computed(() => {
    const permissions = this.permissionsService.permissions();
    return permissions !== null && permissions.includes('members:manage');
  });
  readonly canReadMembers = computed(() => this.permissionsService.hasPermission('members:read'));
  readonly pagination = signal({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  readonly rangeLabel = computed(() => {
    const { page, limit, total } = this.pagination();
    if (!total) {
      return 'Showing 0 of 0 members';
    }

    const first = (page - 1) * limit + 1;
    return `Showing ${first}-${Math.min(page * limit, total)} of ${total} members`;
  });

  ngOnInit(): void {
    this.permissionsService.loadPermissions().subscribe({
      error: (error) => console.error('Failed to load permissions:', error),
    });

    this.requests
      .pipe(
        switchMap(({ search, page, limit, debounce }) => {
          this.isLoading.set(true);
          this.hasError.set(false);
          return timer(debounce ? 300 : 0).pipe(
            switchMap(() => this.settingsService.getOrganizationMembers(search, page, limit)),
            catchError((error: unknown) => {
              const forbidden = error instanceof HttpErrorResponse && error.status === 403;
              this.hasError.set(!forbidden);
              this.members.set([]);
              const message =
                error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
                  ? error.error.message
                  : forbidden
                    ? 'You do not have permission to view organization members.'
                    : 'Failed to load organization members.';
              this.snackbarService.error(message);
              return EMPTY;
            }),
            finalize(() => this.isLoading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response: OrganizationMembersResponse) => {
        if (!response || !Array.isArray(response.data) || !response.pagination) {
          this.hasError.set(true);
          this.members.set([]);
          this.snackbarService.error('The members response is missing member data or pagination details.');
          return;
        }

        this.members.set(response.data);
        this.pagination.set(response.pagination);
      });

    this.loadMembers(1, this.pagination().limit);
  }

  onSearchInput(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }

    this.search.set(input.value);
    this.loadMembers(1, this.pagination().limit, true);
  }

  clearSearch(): void {
    this.search.set('');
    this.loadMembers(1, this.pagination().limit);
  }

  onPageChange(event: PageEvent): void {
    this.loadMembers(event.pageIndex + 1, event.pageSize);
  }

  openPermissions(member: OrganizationMember): void {
    if (member.isOwner) {
      return;
    }

    this.dialog
      .open<MemberPermissionsModalComponent, { member: OrganizationMember }, string[]>(
        MemberPermissionsModalComponent,
        {
          data: { member },
          panelClass: 'member-permissions-modal',
          width: '680px',
          maxWidth: 'calc(100vw - 24px)',
          maxHeight: 'calc(100vh - 24px)',
          autoFocus: false,
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((permissions) => {
        if (!permissions) {
          return;
        }

        this.members.update((members) =>
          members.map((current) => (current.id === member.id ? { ...current, permissions } : current)),
        );
      });
  }

  addMember(): void {
    this.dialog
      .open<AddOrganizationMemberModalComponent, void, boolean>(AddOrganizationMemberModalComponent, {
        panelClass: 'add-organization-member-modal',
        width: '680px',
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 'calc(100vh - 24px)',
        autoFocus: false,
        disableClose: true,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((memberCreated) => {
        if (memberCreated) {
          this.search.set('');
          this.loadMembers(1, this.pagination().limit);
        }
      });
  }

  removeMember(member: OrganizationMember): void {
    const data: ConfirmDialogData = {
      title: 'Remove Member?',
      message: `Are you sure you want to remove ${this.memberName(member)} from the organization? This action cannot be undone.`,
      confirmLabel: 'Remove',
      danger: true,
    };

    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        data,
        panelClass: 'confirm-dialog',
        width: '440px',
        maxWidth: 'calc(100vw - 24px)',
        autoFocus: false,
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed !== true) {
          return;
        }

        this.removingMemberId.set(member.id);
        this.settingsService
          .deleteOrganizationMember(member.id)
          .pipe(
            finalize(() => this.removingMemberId.set(null)),
            takeUntilDestroyed(this.destroyRef),
          )
          .subscribe({
            next: () => {
              this.members.update((members) => members.filter((current) => current.id !== member.id));
              this.pagination.update((pagination) => ({
                ...pagination,
                total: Math.max(0, pagination.total - 1),
              }));
              this.snackbarService.success(`${this.memberName(member)} was removed from the organization.`);
            },
            error: (error: unknown) => {
              const message =
                error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
                  ? error.error.message
                  : 'Failed to remove the member.';
              this.snackbarService.error(message);
            },
          });
      });
  }

  onMemberStatusChange(member: OrganizationMember, event: MatSlideToggleChange): void {
    const status = event.checked ? 'ACTIVE' : 'INACTIVE';
    if (status === member.status) {
      return;
    }

    this.updatingMemberId.set(member.id);
    this.settingsService
      .updateOrganizationMemberStatus(member.id, status)
      .pipe(
        finalize(() => this.updatingMemberId.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.members.update((members) =>
            members.map((current) => (current.id === member.id ? { ...current, status } : current)),
          );
          this.snackbarService.success(`${this.memberName(member)} is now ${status.toLowerCase()}.`);
        },
        error: (error: unknown) => {
          event.source.checked = member.status === 'ACTIVE';
          const message =
            error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
              ? error.error.message
              : `Failed to update ${this.memberName(member)}'s status.`;
          this.snackbarService.error(message);
        },
      });
  }

  memberStatusAction(member: OrganizationMember): string {
    return member.status === 'ACTIVE' ? 'Deactivate' : 'Activate';
  }

  memberStatusIcon(member: OrganizationMember): string {
    return member.status === 'ACTIVE' ? 'person_off' : 'person_add';
  }

  retry(): void {
    this.loadMembers(this.pagination().page, this.pagination().limit);
  }

  isCurrentUser(member: OrganizationMember): boolean {
    const userId = this.userService.user()?.id;
    return !!userId && member.userId === userId;
  }

  memberName(member: OrganizationMember): string {
    return `${member.user.firstName} ${member.user.lastName}`.trim();
  }

  memberInitials(member: OrganizationMember): string {
    return `${member.user.firstName.charAt(0)}${member.user.lastName.charAt(0)}`.toUpperCase();
  }

  avatarVariant(member: OrganizationMember): number {
    let hash = 0;
    for (const char of member.id) {
      hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    }
    return hash % 5;
  }

  private loadMembers(page: number, limit: number, debounce = false): void {
    this.requests.next({ search: this.search(), page, limit, debounce });
  }
}
