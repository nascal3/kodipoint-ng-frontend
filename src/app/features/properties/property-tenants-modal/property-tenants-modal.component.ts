import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, OnInit, Output, computed, inject, input, signal } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PageEvent } from '@angular/material/paginator';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { PropertyItem, PropertyTenant, PropertyTenantsResponse } from '@app/features/properties/models/properties.models';
import { PropertyService } from '@app/features/properties/services/properties.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { ThemeService } from '@app/core/services/theme.service';

interface TenantRequest {
  page: number;
  limit: number;
  search: string;
}

@Component({
  selector: 'app-property-tenants-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './property-tenants-modal.component.html',
  styleUrl: './property-tenants-modal.component.scss',
})
export class PropertyTenantsModalComponent implements OnInit {
  private readonly propertyService = inject(PropertyService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly themeService = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly requests = new Subject<TenantRequest>();
  private readonly searchChanges = new Subject<void>();
  private scrollContainer: HTMLElement | null = null;
  private previousOverflowY = '';
  private previousOverflowYPriority = '';

  @Output() readonly closed = new EventEmitter<void>();
  readonly property = input.required<PropertyItem>();
  readonly tenants = signal<PropertyTenant[]>([]);
  readonly activeCount = signal(0);
  readonly pagination = signal({
    page: 1,
    limit: 5,
    totalCount: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  readonly searchQuery = signal('');
  readonly isLoading = signal(true);
  readonly error = signal('');
  readonly isLightTheme = computed(() => !this.themeService.darkMode());
  readonly pageSizes = [5, 10, 25, 50];
  readonly displayedColumns = ['tenant', 'phone', 'unit', 'movedIn', 'monthlyRent', 'status'];

  ngOnInit(): void {
    this.lockPageScroll();

    this.requests.pipe(
      switchMap(({ page, limit, search }) => {
        this.isLoading.set(true);
        this.error.set('');
        return this.propertyService.getPropertyTenants(this.property().id, page, limit, search).pipe(
          catchError((error: unknown) => {
            console.error('Failed to load property tenants:', error);
            const message = getErrorMessage(error, 'Could not load tenants for this property. Please try again.', 'You do not have permission to view tenants.');
            this.error.set(message);
            this.snackbarService.error(message);
            this.isLoading.set(false);
            return EMPTY;
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((response: PropertyTenantsResponse) => {
      this.tenants.set(response.data);
      this.activeCount.set(response.activeCount);
      this.pagination.set(response.pagination);
      this.isLoading.set(false);
    });

    this.searchChanges.pipe(
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.loadTenants(1, this.pagination().limit));

    this.loadTenants(1, this.pagination().limit);
  }

  close(): void {
    this.closed.emit();
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.searchChanges.next();
  }

  retry(): void {
    this.loadTenants(this.pagination().page, this.pagination().limit);
  }

  onPageChange(event: PageEvent): void {
    if (this.isLoading()) return;
    const page = event.pageSize === this.pagination().limit ? event.pageIndex + 1 : 1;
    this.loadTenants(page, event.pageSize);
  }

  goToTenant(tenant: PropertyTenant): void {
    const name = `${tenant.firstName ?? ''} ${tenant.lastName ?? ''}`.trim();
    this.closed.emit();
    this.router.navigate(['/tenants'], { queryParams: { search: name } });
  }

  getInitials(tenant: PropertyTenant): string {
    return `${tenant.firstName?.[0] ?? ''}${tenant.lastName?.[0] ?? ''}`.toUpperCase();
  }

  getAvatarColor(index: number): string {
    return ['green', 'gold', 'purple', 'rose'][index % 4];
  }

  formatDate(value: string): string {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    const date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
  }

  formatRent(amount: number): string {
    return Number.isFinite(Number(amount)) ? Number(amount).toLocaleString() : String(amount);
  }

  private loadTenants(page: number, limit: number): void {
    this.pagination.update((current) => ({ ...current, page, limit }));
    this.requests.next({ page, limit, search: this.searchQuery().trim() });
  }

  private lockPageScroll(): void {
    this.scrollContainer = this.document.querySelector<HTMLElement>('.shell-content');
    if (!this.scrollContainer) return;

    this.previousOverflowY = this.scrollContainer.style.getPropertyValue('overflow-y');
    this.previousOverflowYPriority = this.scrollContainer.style.getPropertyPriority('overflow-y');
    this.scrollContainer.style.setProperty('overflow-y', 'hidden');

    this.destroyRef.onDestroy(() => {
      if (!this.scrollContainer) return;
      if (this.previousOverflowY) {
        this.scrollContainer.style.setProperty('overflow-y', this.previousOverflowY, this.previousOverflowYPriority);
      } else {
        this.scrollContainer.style.removeProperty('overflow-y');
      }
    });
  }
}
