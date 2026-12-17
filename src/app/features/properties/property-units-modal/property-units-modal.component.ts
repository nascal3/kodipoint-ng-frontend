import { ChangeDetectionStrategy, Component, DestroyRef, EventEmitter, OnDestroy, OnInit, Output, computed, inject, input, signal } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, debounceTime, switchMap } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { PropertyItem, PropertyUnit, propertyUseType } from '@app/features/properties/models/properties.models';
import { PropertyService } from '@app/features/properties/services/properties.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { PermissionsService } from '@app/core/services/permissions.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { AssignTenantModalComponent } from '@app/features/properties/assign-tenant-modal/assign-tenant-modal.component';
import { EditPropertyUnitModalComponent } from '@app/features/properties/edit-property-unit-modal/edit-property-unit-modal.component';
import { TenantsService } from '@app/features/tenants/services/tenants.service';

interface UnitRequest {
  page: number;
  limit: number;
  filters: { propertyUseType?: propertyUseType; status?: string; unitNumber?: string };
}

@Component({
  selector: 'app-property-units-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, AssignTenantModalComponent, EditPropertyUnitModalComponent, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './property-units-modal.component.html',
  styleUrl: './property-units-modal.component.scss',
})
export class PropertyUnitsModalComponent implements OnInit, OnDestroy {
  private readonly propertyService = inject(PropertyService);
  private readonly tenantsService = inject(TenantsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly permissionsService = inject(PermissionsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly unitRequests = new Subject<UnitRequest>();
  private readonly unitNumberSearchChanges = new Subject<void>();
  private scrollContainer: HTMLElement | null = null;
  private previousOverflowY = '';
  private previousOverflowYPriority = '';

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly addUnitRequested = new EventEmitter<void>();
  @Output() readonly tenantAssigned = new EventEmitter<void>();

  readonly property = input.required<PropertyItem>();
  readonly units = signal<PropertyUnit[]>([]);
  readonly pagination = signal({
    page: 1,
    limit: 10,
    totalCount: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  readonly isLoading = signal(true);
  readonly error = signal('');
  readonly selectedStatus = signal('');
  readonly selectedPropertyUseType = signal<propertyUseType | ''>('');
  readonly unitNumberQuery = signal('');
  readonly statusOptions = [
    { value: '', label: 'All Units' },
    { value: 'OCCUPIED', label: 'Occupied' },
    { value: 'AVAILABLE', label: 'Available' },
    { value: 'MAINTENANCE', label: 'Maintenance' },
    { value: 'ARCHIVED', label: 'Archived' },
  ];
  readonly propertyUseTypeOptions: { value: propertyUseType | ''; label: string }[] = [
    { value: '', label: 'All Unit Types' },
    { value: 'RESIDENTIAL', label: 'Residential' },
    { value: 'COMMERCIAL', label: 'Commercial' },
    { value: 'MIXED', label: 'Mixed Use' },
  ];
  readonly hasActiveFilters = computed(() =>
    Boolean(this.selectedStatus() || this.selectedPropertyUseType() || this.unitNumberQuery().trim())
  );
  readonly canWriteUnits = computed(() => this.permissionsService.hasPermission('property_units:write'));
  readonly canReadUnits = computed(() => this.permissionsService.hasPermission('property_units:read'));
  readonly canManageTenancies = computed(() => this.permissionsService.hasPermission('tenancies:write'));
  readonly displayedColumns = [
    'unitNumber',
    'bedrooms',
    'unitType',
    'marketRent',
    'billingFrequency',
    'status',
    'tenantLease',
    'actions',
  ];
  readonly occupiedCount = computed(() => this.units().filter((unit) => unit.status === 'OCCUPIED' || unit.status === 'NOTICE').length);
  readonly availableCount = computed(() => this.units().filter((unit) => unit.status === 'AVAILABLE').length);
  readonly occupiedRate = computed(() => {
    const count = this.units().length;
    return count ? Math.round((this.occupiedCount() / count) * 100) : 0;
  });
  readonly pageRentTotal = computed(() =>
    this.units()
      .filter((unit) => unit.status === 'OCCUPIED'|| unit.status === 'NOTICE')
      .reduce((total, unit) => total + Number(unit.marketRent), 0)
  );
  readonly assigningUnit = signal<PropertyUnit | null>(null);
  readonly editingUnit = signal<PropertyUnit | null>(null);
  readonly unassigningUnit = signal<PropertyUnit | null>(null);
  readonly isUnassigning = signal(false);
  readonly unassignError = signal('');
  readonly unassignEndDate = signal<Date | null>(null);
  readonly minimumUnassignDate = computed(() => {
    const assignedAt = this.unassigningUnit()?.assigned_at;
    if (!assignedAt) return null;

    const assignedDate = this.parseCalendarDate(assignedAt);
    return assignedDate
      ? new Date(assignedDate.getFullYear(), assignedDate.getMonth(), assignedDate.getDate() + 1)
      : null;
  });
  readonly unassignDateFilter = (date: Date | null): boolean => this.isUnassignDateAllowed(date);

  ngOnInit(): void {
    this.permissionsService.loadPermissions().subscribe({
      error: (error) => console.error('Failed to load permissions:', error),
    });
    this.lockPageScroll();

    this.unitRequests.pipe(
      switchMap(({ page, limit, filters }) => this.propertyService.getPropertyUnits(
        this.property().id,
        page,
        limit,
        'DESC',
        filters
      ).pipe(
        catchError((error: unknown) => {
          console.error('Failed to load property units:', error);
          const message = getErrorMessage(error, 'Could not load units for this property. Please try again.', 'You do not have permission to view property units.');
          this.error.set(message);
          this.snackbarService.error(message);
          this.isLoading.set(false);
          return EMPTY;
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((response) => {
      this.units.set(response.data);
      this.pagination.set(response.pagination);
      this.isLoading.set(false);
    });

    this.unitNumberSearchChanges.pipe(
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.applyFilters());

    this.loadUnits(1);
  }

  ngOnDestroy(): void {
    if (!this.scrollContainer) return;

    if (this.previousOverflowY) {
      this.scrollContainer.style.setProperty('overflow-y', this.previousOverflowY, this.previousOverflowYPriority);
    } else {
      this.scrollContainer.style.removeProperty('overflow-y');
    }
  }

  close(): void {
    this.closed.emit();
  }

  onPageChange(event: PageEvent): void {
    if (this.isLoading()) return;

    const page = event.pageSize === this.pagination().limit
      ? event.pageIndex + 1
      : 1;
    this.pagination.update((current) => ({ ...current, page, limit: event.pageSize }));
    this.loadUnits(page, event.pageSize);
  }

  onStatusChange(status: string): void {
    this.selectedStatus.set(status);
    this.applyFilters();
  }

  onPropertyUseTypeChange(propertyUseType: propertyUseType | ''): void {
    this.selectedPropertyUseType.set(propertyUseType);
    this.applyFilters();
  }

  onUnitNumberChange(unitNumber: string): void {
    this.unitNumberQuery.set(unitNumber);
    this.unitNumberSearchChanges.next();
  }

  statusLabel(): string {
    return this.statusOptions.find((option) => option.value === this.selectedStatus())?.label ?? 'All Units';
  }

  propertyUseTypeLabel(): string {
    return this.propertyUseTypeOptions.find((option) => option.value === this.selectedPropertyUseType())?.label ?? 'All Unit Types';
  }

  retry(): void {
    this.loadUnits(this.pagination().page, this.pagination().limit);
  }

  refresh(): void {
    this.pagination.update((current) => ({ ...current, page: 1 }));
    this.loadUnits(1, this.pagination().limit);
  }

  refreshCurrentPage(): void {
    this.loadUnits(this.pagination().page, this.pagination().limit);
  }

  openAssignTenant(unit: PropertyUnit): void {
    this.assigningUnit.set(unit);
  }

  closeAssignTenant(): void {
    this.assigningUnit.set(null);
  }

  onTenantAssigned(): void {
    this.closeAssignTenant();
    this.refreshCurrentPage();
    this.tenantAssigned.emit();
  }

  openEditUnit(unit: PropertyUnit): void {
    this.editingUnit.set(unit);
  }

  closeEditUnit(): void {
    this.editingUnit.set(null);
  }

  onUnitUpdated(): void {
    this.closeEditUnit();
    this.refreshCurrentPage();
  }

  openUnassignConfirmation(unit: PropertyUnit): void {
    this.unassignError.set('');
    this.unassignEndDate.set(null);
    this.unassigningUnit.set(unit);
  }

  closeUnassignConfirmation(): void {
    if (this.isUnassigning()) return;

    this.unassignError.set('');
    this.unassigningUnit.set(null);
  }

  confirmUnassign(unit: PropertyUnit): void {
    if (this.isUnassigning()) return;
    if (!unit.tenancyId) {
      this.unassignError.set('Could not unassign this tenant because the tenancy ID is unavailable.');
      return;
    }
    const endDate = this.unassignEndDate();
    if (!endDate || !this.isUnassignDateAllowed(endDate)) {
      this.unassignError.set('Choose an end date later than the tenancy assignment date.');
      return;
    }

    this.isUnassigning.set(true);
    this.unassignError.set('');
    this.tenantsService.unassignTenancy(unit.tenancyId, { endDate: this.formatDate(endDate) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.isUnassigning.set(false);
          this.closeUnassignConfirmation();
          this.snackbarService.success('Tenant unassigned successfully.');
          this.refreshCurrentPage();
        },
        error: (error: unknown) => {
          console.error('Failed to unassign tenant from property unit:', error);
          const message = getErrorMessage(error, 'Could not unassign tenant. Please try again.', 'You do not have permission to unassign tenants.');
          this.unassignError.set(message);
          this.snackbarService.error(message);
          this.isUnassigning.set(false);
        },
      });
  }

  isUnassignDateAllowed(date: Date | null): boolean {
    const minimumDate = this.minimumUnassignDate();
    return Boolean(date && minimumDate && date >= minimumDate);
  }

  formatLeaseStartDate(date: string | null): string {
    if (!date) return 'N/A';
    const parsedDate = this.parseCalendarDate(date);
    return parsedDate
      ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(parsedDate)
      : 'N/A';
  }

  formatRent(amount: number | string): string {
    const value = Number(amount);
    return Number.isFinite(value) ? value.toLocaleString('en-KE') : String(amount);
  }

  formatFrequency(frequency: string): string {
    return frequency.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  getInitials(name: string): string {
    return name?.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
  }

  getAvatarColor(index: number): string {
    return ['blue', 'green', 'purple', 'gold'][index % 4];
  }

  exportUnits(): void {
    const columns = [
      'Unit Number',
      'Bedrooms',
      'Unit Type',
      'Market Rent',
      'Billing Frequency',
      'Status',
      'Active Tenant / Lease',
      'Charges',
    ];
    const rows = this.units().map((unit) => [
      unit.unitNumber,
      String(unit.bedroomCount),
      unit.propertyUseType,
      unit.marketRent,
      unit.billingFrequency,
      unit.status,
      unit.tenantName || (unit.status === 'AVAILABLE' ? 'Vacant - Ready to Lease' : 'No tenant information'),
      unit.charges.map((charge) => `${charge.name}: ${charge.effectiveAmount}`).join('; '),
    ]);
    const csv = [columns, ...rows]
      .map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(','))
      .join('\r\n');
    const blobUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${this.property().name.replace(/[^a-z0-9-_]+/gi, '-')}-units-page-${this.pagination().page}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 0);
  }

  private loadUnits(page: number, limit = this.pagination().limit): void {
    this.isLoading.set(true);
    this.error.set('');
    const selectedPropertyUseType = this.selectedPropertyUseType();
    this.unitRequests.next({
      page,
      limit,
      filters: {
        ...(this.selectedStatus() ? { status: this.selectedStatus() } : {}),
        ...(selectedPropertyUseType ? { propertyUseType: selectedPropertyUseType } : {}),
        ...(this.unitNumberQuery().trim() ? { unitNumber: this.unitNumberQuery().trim() } : {}),
      },
    });
  }

  private applyFilters(): void {
    this.pagination.update((current) => ({ ...current, page: 1 }));
    this.loadUnits(1, this.pagination().limit);
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private parseCalendarDate(value: string): Date | null {
    const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
    const parsedDate = isoDate
      ? new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]))
      : new Date(value);
    if (Number.isNaN(parsedDate.getTime())) return null;

    const calendarDate = new Date(parsedDate.getFullYear(), parsedDate.getMonth(), parsedDate.getDate());
    if (isoDate && this.formatDate(calendarDate) !== `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`) return null;
    return calendarDate;
  }

  private lockPageScroll(): void {
    this.scrollContainer = this.document.querySelector<HTMLElement>('.shell-content');
    if (!this.scrollContainer) return;

    this.previousOverflowY = this.scrollContainer.style.getPropertyValue('overflow-y');
    this.previousOverflowYPriority = this.scrollContainer.style.getPropertyPriority('overflow-y');
    this.scrollContainer.style.setProperty('overflow-y', 'hidden');
  }
}
