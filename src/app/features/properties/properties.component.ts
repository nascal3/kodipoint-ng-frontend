import { ChangeDetectionStrategy, Component, DestroyRef, ViewChild, inject, OnInit, signal } from '@angular/core';
import {CommonModule, NgOptimizedImage} from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { PropertyService } from '@app/features/properties/services/properties.service';
import { DashboardService } from '@app/features/dashboard/services/dashboard.service';
import { Country, PropertyItem, propertyUseType } from '@app/features/properties/models/properties.models';
import { EMPTY, Subject, catchError, debounceTime, map, merge, of, skip, switchMap, forkJoin } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AddPropertyModalComponent } from '@app/features/properties/add-property-modal/add-property-modal.component';
import { PropertyChargesModalComponent } from '@app/features/properties/property-charges-modal/property-charges-modal.component';
import { EditPropertyModalComponent } from '@app/features/properties/edit-property-modal/edit-property-modal.component';
import { AddPropertyUnitModalComponent } from '@app/features/properties/add-property-unit-modal/add-property-unit-modal.component';
import { PropertyUnitsModalComponent } from '@app/features/properties/property-units-modal/property-units-modal.component';
import { PropertyTenantsModalComponent } from '@app/features/properties/property-tenants-modal/property-tenants-modal.component';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { PermissionsService } from '@app/core/services/permissions.service';
import { getErrorMessage, isForbiddenError } from '@app/shared/utils/error-message.util';

@Component({
  selector: 'app-properties',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ...MATERIAL_MODULES,
    AddPropertyModalComponent,
    PropertyChargesModalComponent,
    EditPropertyModalComponent,
    AddPropertyUnitModalComponent,
    PropertyUnitsModalComponent,
    PropertyTenantsModalComponent,
    NgOptimizedImage,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './properties.component.html',
  styleUrl: './properties.component.scss',
})
export class PropertiesComponent implements OnInit {
  private readonly propertyService = inject(PropertyService);
  private readonly dashboardService = inject(DashboardService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly permissionsService = inject(PermissionsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  @ViewChild(PropertyUnitsModalComponent) private readonly unitsModal?: PropertyUnitsModalComponent;
  private readonly propertyFiltersChanged = new Subject<void>();
  private readonly kpiRefresh = new Subject<void>();
  private readonly nonArchivedStatuses = ['ACTIVE', 'INACTIVE', 'MAINTENANCE'];

  readonly projectedRent = signal({
    currency: '--',
    amount: '--',
    valuation: '--',
  });
  readonly projectedRentLoading = signal(true);
  readonly projectedRentAccessDenied = signal(false);

  readonly occupancyKpi = signal({
    percentage: '--',
    unitRatio: '-- / --',
    progress: 0,
    vacantText: '--',
  });
  readonly occupancyKpiLoading = signal(true);
  readonly occupancyKpiAccessDenied = signal(false);

  readonly collectedVsOwed = signal({
    collectedLabel: 'Collected (--%)',
    collectedCurrency: '--',
    collectedAmount: '--',
    owedLabel: 'Owed (--%)',
    owedCurrency: '--',
    owedAmount: '--',
    collectedPercent: 0,
    owedPercent: 0
  });
  readonly collectedVsOwedLoading = signal(true);
  readonly collectedVsOwedAccessDenied = signal(false);

  readonly tenantAvatars = signal([
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1507591064344-4c75ce158b45?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1463453091185-61582044d556?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1544723795-3fb6469f5b39?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1489424731084-a5d8b219a5bb?w=100&auto=format&fit=crop&q=80',
  ]);

  private readonly propertyImageCache = new Map<string, string>();
  private readonly propertyImagesByUseType: Record<propertyUseType, string[]> = {
    RESIDENTIAL: [
      ...this.buildImagePaths('apartments', 'apartment', 10),
      ...this.buildImagePaths('townhouse', 'townhouse', 9),
    ],
    COMMERCIAL: this.buildImagePaths('commercial', 'commercial', 6),
    MIXED: [
      ...this.buildImagePaths('commercial', 'commercial', 6),
      ...this.buildImagePaths('mixed_use', 'mixed_use', 6),
    ],
  };

  readonly properties = signal<PropertyItem[]>([]);
  readonly propertiesAccessDenied = signal(false);
  readonly isLoadingProperties = signal(true);
  readonly isLoadingMore = signal(false);
  readonly propertyLoadingSkeletons = [0, 1, 2, 3, 4, 5];
  readonly currentPage = signal(1);
  readonly hasNextPage = signal(false);
  readonly isAddPropertyModalOpen = signal(false);
  readonly isChargesModalOpen = signal(false);
  readonly isEditPropertyModalOpen = signal(false);
  readonly isAddUnitModalOpen = signal(false);
  readonly isUnitsModalOpen = signal(false);
  readonly tenantModalProperty = signal<PropertyItem | null>(null);
  readonly selectedPropertyId = signal('');
  readonly selectedProperty = signal<PropertyItem | null>(null);
  readonly unitsModalProperty = signal<PropertyItem | null>(null);
  readonly selectedCountry = signal('All Countries');
  readonly selectedStatus = signal<string[]>([...this.nonArchivedStatuses]);
  readonly searchQuery = signal('');
  readonly currentView = signal<'grid' | 'list'>('grid');
  readonly countries = signal<Country[]>([]);
  readonly canWriteProperties = this.permissionsService.canWriteProperties;

  readonly statuses = [
    { code: 'ACTIVE', label: 'Active' },
    { code: 'MAINTENANCE', label: 'Under Maintenance' },
    { code: 'INACTIVE', label: 'Inactive' },
    { code: 'ARCHIVED', label: 'Deleted' },
  ];

  ngOnInit(): void {
    this.permissionsService.loadPermissions().subscribe({
      error: (error) => console.error('Failed to load permissions:', error),
    });

    const initialSearch = this.route.snapshot.queryParamMap.get('search') ?? '';
    if (initialSearch) {
      this.searchQuery.set(initialSearch);
    }

    this.route.queryParamMap
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const search = params.get('search') ?? '';
        if (search !== this.searchQuery()) {
          this.searchQuery.set(search);
          this.propertyFiltersChanged.next();
        }
      });

    this.watchPropertyFilters();
    this.watchKpiRefresh();
    this.loadCountries();
    this.loadProjectedRent();
    this.loadOccupancyData();
    this.loadTotalRentOwed();
  }

  formatAmount(amount: number | string): string {
    const raw = String(amount).trim();
    const [integerPart, ...fractionParts] = raw.split('.');
    const fraction = fractionParts.length ? `.${fractionParts.join('.')}` : '';
    const negative = integerPart.startsWith('-');
    const digits = negative ? integerPart.slice(1) : integerPart;
    if (!/^\d+$/.test(digits)) {
      return raw;
    }
    return `${negative ? '-' : ''}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction}`;
  }

  readonly placeholderAvatar = 'avatar/placeholder.svg';

  getTenantAvatars(property: PropertyItem): string[] {
    const avatars = [...this.tenantAvatars()];
    let seed = 0;
    for (const ch of property.id) {
      seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    }
    for (let i = avatars.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [avatars[i], avatars[j]] = [avatars[j], avatars[i]];
    }
    return avatars.slice(0, 4);
  }

  onAvatarError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.dataset['fallback']) {
      img.dataset['fallback'] = 'true';
      img.src = this.placeholderAvatar;
    }
  }

  getPropertyImage(property: PropertyItem): string {
    const cached = this.propertyImageCache.get(property.id);
    if (cached) {
      return cached;
    }

    const images = this.propertyImagesByUseType[property.propertyUseType]
      ?? this.propertyImagesByUseType.RESIDENTIAL;
    const image = images[Math.floor(Math.random() * images.length)];
    this.propertyImageCache.set(property.id, image);
    return image;
  }

  private buildImagePaths(folder: string, prefix: string, count: number): string[] {
    return Array.from(
      { length: count },
      (_, index) => `properties/${folder}/${prefix}_${index + 1}.webp`
    );
  }

  setView(view: 'grid' | 'list'): void {
    this.currentView.set(view);
  }

  onSearchQueryChange(query: string): void {
    this.searchQuery.set(query);
    this.propertyFiltersChanged.next();
  }

  onCountryChange(country: string): void {
    this.selectedCountry.set(country);
    this.propertyFiltersChanged.next();
  }

  onStatusChange(statuses: string[]): void {
    this.selectedStatus.set(statuses);
    this.propertyFiltersChanged.next();
  }

  openAddPropertyModal(): void {
    this.isAddPropertyModalOpen.set(true);
  }

  closeAddPropertyModal(): void {
    this.isAddPropertyModalOpen.set(false);
  }

  onPropertyCreated(): void {
    this.closeAddPropertyModal();
    this.propertyFiltersChanged.next();
    this.kpiRefresh.next();
  }

  openChargesModal(propertyId: string): void {
    this.selectedPropertyId.set(propertyId);
    this.isChargesModalOpen.set(true);
  }

  openAddUnitModal(property: PropertyItem): void {
    this.selectedProperty.set(property);
    this.isAddUnitModalOpen.set(true);
  }

  openPropertyUnits(property: PropertyItem): void {
    if (property.status !== 'ARCHIVED') {
      this.unitsModalProperty.set(property);
      this.isUnitsModalOpen.set(true);
    }
  }

  closeUnitsModal(): void {
    this.isUnitsModalOpen.set(false);
    this.unitsModalProperty.set(null);
  }

  openTenantsModal(property: PropertyItem): void {
    this.tenantModalProperty.set(property);
  }

  closeTenantsModal(): void {
    this.tenantModalProperty.set(null);
  }

  addUnitFromUnitsModal(): void {
    const property = this.unitsModalProperty();
    if (property) this.openAddUnitModal(property);
  }

  closeAddUnitModal(): void {
    this.isAddUnitModalOpen.set(false);
    this.selectedProperty.set(null);
  }

  onUnitCreated(): void {
    this.closeAddUnitModal();
    this.unitsModal?.refresh();
    this.propertyFiltersChanged.next();
    this.kpiRefresh.next();
  }

  onTenantAssigned(): void {
    this.propertyFiltersChanged.next();
    this.kpiRefresh.next();
  }

  closeChargesModal(): void {
    this.isChargesModalOpen.set(false);
    this.selectedPropertyId.set('');
  }

  openEditPropertyModal(property: PropertyItem): void {
    this.selectedProperty.set(property);
    this.isEditPropertyModalOpen.set(true);
  }

  closeEditPropertyModal(): void {
    this.isEditPropertyModalOpen.set(false);
    this.selectedProperty.set(null);
  }

  onPropertyUpdated(): void {
    this.closeEditPropertyModal();
    this.propertyFiltersChanged.next();
    this.kpiRefresh.next();
  }

  onPropertyDeleted(): void {
    this.closeEditPropertyModal();
    this.propertyFiltersChanged.next();
    this.kpiRefresh.next();
  }

  loadMoreProperties(): void {
    if (this.isLoadingMore() || !this.hasNextPage()) {
      return;
    }

    this.isLoadingMore.set(true);
    const nextPage = this.currentPage() + 1;
    const filters = this.getPropertyFilters();

    this.propertyService.getProperties(nextPage, 10, 'DESC', filters).pipe(
      catchError((error: unknown) => {
        console.error('Failed to load more properties:', error);
        this.propertiesAccessDenied.set(isForbiddenError(error));
        this.snackbarService.error(getErrorMessage(error, 'Could not load more properties. Please try again.', 'You do not have permission to view properties.'));
        this.isLoadingMore.set(false);
        return EMPTY;
      })
    ).subscribe((response) => {
      this.properties.update((current) => [...current, ...response.data]);
      this.currentPage.set(nextPage);
      this.hasNextPage.set(response.pagination.hasNextPage);
      this.isLoadingMore.set(false);
    });
  }

  private watchPropertyFilters(): void {
    merge(
      of(undefined),
      this.propertyFiltersChanged.pipe(debounceTime(300))
    ).pipe(
      map(() => this.getPropertyFilters()),
      switchMap((filters) => {
        this.isLoadingProperties.set(true);
        return this.propertyService.getProperties(1, 10, 'DESC', filters).pipe(
          catchError((error: unknown) => {
            console.error('Failed to load properties data:', error);
            this.propertiesAccessDenied.set(isForbiddenError(error));
            this.snackbarService.error(getErrorMessage(error, 'Could not load properties. Please try again.', 'You do not have permission to view properties.'));
            this.isLoadingProperties.set(false);
            return EMPTY;
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((response) => {
      this.propertiesAccessDenied.set(false);
      this.properties.set(response.data);
      this.currentPage.set(1);
      this.hasNextPage.set(response.pagination.hasNextPage);
      this.isLoadingProperties.set(false);
    });
  }

  private watchKpiRefresh(): void {
    this.kpiRefresh.pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.projectedRentLoading.set(true);
      this.occupancyKpiLoading.set(true);
      this.collectedVsOwedLoading.set(true);
      this.dashboardService.clearPortfolioOccupancyCache();
      this.loadProjectedRent();
      this.loadOccupancyData();
      this.loadTotalRentOwed();
    });
  }

  private getPropertyFilters(): { country?: string; status?: string | string[]; name?: string } {
    const country = this.selectedCountry();
    const selectedStatuses = this.selectedStatus();
    const name = this.searchQuery().trim();

    return {
      ...(country !== 'All Countries' ? { country } : {}),
      status: selectedStatuses.length > 0 ? selectedStatuses : this.nonArchivedStatuses,
      ...(name ? { name } : {}),
    };
  }

  private loadCountries(): void {
    this.propertyService.getCountries().subscribe({
      next: (countries) => {
        this.countries.set(countries);
      },
      error: (error) => {
        console.error('Failed to load countries:', error);
        this.snackbarService.error(getErrorMessage(error, 'Could not load countries. Please try again.', 'You do not have permission to view countries.'));
      },
    });
  }

  private loadProjectedRent(): void {
    this.projectedRentLoading.set(true);
    this.projectedRentAccessDenied.set(false);
    this.propertyService.getProjectedRent(1, 10, 'DESC').subscribe({
      next: (response) => {
        const summary = response.summary;
        if (summary) {
          this.projectedRent.update((current) => ({
            ...current,
            currency: summary.currency,
            amount: summary.totalProjectedRent,
            valuation: `${summary.currency} ${this.formatAmount(summary.totalPotentialRent)}`,
          }));
        }
        this.projectedRentLoading.set(false);
      },
      error: (error) => {
        console.error('Failed to load projected rent data:', error);
        this.projectedRentAccessDenied.set(isForbiddenError(error));
        this.projectedRentLoading.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load projected rent data.', 'You do not have permission to view rent reports.'));
      },
    });
  }

  private loadOccupancyData(): void {
    this.occupancyKpiLoading.set(true);
    this.occupancyKpiAccessDenied.set(false);
    this.dashboardService.getPortfolioOccupancy().subscribe({
      next: (response) => {
        const { occupancyPercentage, totalUnits, vacantUnits, occupiedUnits} = response;
        this.occupancyKpi.update((current) => ({
          ...current,
          percentage: `${occupancyPercentage}%`,
          unitRatio: `${occupiedUnits} / ${totalUnits} Units`,
          progress: occupancyPercentage,
          vacantText: `${vacantUnits} Vacant Units`,
        }));
        this.occupancyKpiLoading.set(false);
      },
      error: (error) => {
        console.error('Failed to load portfolio occupancy data:', error);
        this.occupancyKpiAccessDenied.set(isForbiddenError(error));
        this.occupancyKpiLoading.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load portfolio occupancy data.', 'You do not have permission to view occupancy data.'));
      },
    });
  }

  private loadTotalRentOwed(): void {
    this.collectedVsOwedLoading.set(true);
    this.collectedVsOwedAccessDenied.set(false);
    const fromDate = new Date();
    fromDate.setMonth(fromDate.getMonth() - 1);
    const toDate = new Date();

    forkJoin({
      owed: this.dashboardService.getTotalRentOwed(fromDate, toDate),
      collected: this.dashboardService.getAllPropertiesIncome(fromDate, toDate),
    }).subscribe({
      next: ({ owed, collected }) => {
        const totalOwed = Number(owed.summary.totalOwed);
        const totalCollected = Number(collected.summary.totalIncome);
        const totalAmount = totalOwed + totalCollected;

        const owedPercent = totalAmount > 0 ? (totalOwed / totalAmount) * 100 : 0;
        const collectedPercent = totalAmount > 0 ? (totalCollected / totalAmount) * 100 : 0;
        const owedCurrency = owed.summary.currency ?? '--';
        const collectedCurrency = collected.summary.currency ?? '--';

        this.collectedVsOwed.update((current) => ({
          ...current,
          collectedLabel: `Collected (${collectedPercent.toFixed(1)}%)`,
          collectedAmount: this.formatAmount(collected.summary.totalIncome),
          owedAmount: this.formatAmount(owed.summary.totalOwed),
          collectedPercent,
          collectedCurrency,
          owedPercent,
          owedCurrency,
          owedLabel: `Owed (${owedPercent.toFixed(1)}%)`,
        }));
        this.collectedVsOwedLoading.set(false);
      },
      error: (error) => {
        console.error('Failed to load rent collection data:', error);
        this.collectedVsOwedAccessDenied.set(isForbiddenError(error));
        this.collectedVsOwedLoading.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load rent collection data.', 'You do not have permission to view rent reports.'));
      },
    });
  }
}
