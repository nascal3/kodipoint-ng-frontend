import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { PageEvent } from '@angular/material/paginator';
import { EMPTY, Subject, catchError, finalize, switchMap, timer } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { OrganizationMember, OrganizationMembersResponse } from '../../models/settings.interface';
import { SettingsService } from '../../services/settings.service';
import { MemberPermissionsDialogComponent } from './member-permissions-dialog/member-permissions-dialog.component';
import { AddOrganizationMemberDialogComponent } from './add-organization-member-dialog/add-organization-member-dialog.component';

interface MembersQuery {
  search: string;
  page: number;
  limit: number;
  debounce: boolean;
}

@Component({
  selector: 'app-members-permissions-settings',
  standalone: true,
  imports: [...MATERIAL_MODULES, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members-permissions-settings.component.html',
  styleUrl: './members-permissions-settings.component.scss',
})
export class MembersPermissionsSettingsComponent implements OnInit {
  private readonly settingsService = inject(SettingsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new Subject<MembersQuery>();

  readonly search = signal('');
  readonly members = signal<OrganizationMember[]>([]);
  readonly displayedColumns = ['member', 'phone', 'createdAt', 'status', 'permissions'];
  readonly isLoading = signal(false);
  readonly hasError = signal(false);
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
    this.requests
      .pipe(
        switchMap(({ search, page, limit, debounce }) => {
          this.isLoading.set(true);
          this.hasError.set(false);
          return timer(debounce ? 300 : 0).pipe(
            switchMap(() => this.settingsService.getOrganizationMembers(search, page, limit)),
            catchError((error: unknown) => {
              this.hasError.set(true);
              this.members.set([]);
              const message =
                error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
                  ? error.error.message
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
    this.dialog
      .open<MemberPermissionsDialogComponent, { member: OrganizationMember }, string[]>(
        MemberPermissionsDialogComponent,
        {
          data: { member },
          panelClass: 'member-permissions-dialog',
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
      .open<AddOrganizationMemberDialogComponent, void, boolean>(AddOrganizationMemberDialogComponent, {
        panelClass: 'add-organization-member-dialog',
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

  retry(): void {
    this.loadMembers(this.pagination().page, this.pagination().limit);
  }

  memberName(member: OrganizationMember): string {
    return `${member.user.firstName} ${member.user.lastName}`.trim();
  }

  memberInitials(member: OrganizationMember): string {
    return `${member.user.firstName.charAt(0)}${member.user.lastName.charAt(0)}`.toUpperCase();
  }

  private loadMembers(page: number, limit: number, debounce = false): void {
    this.requests.next({ search: this.search(), page, limit, debounce });
  }
}
