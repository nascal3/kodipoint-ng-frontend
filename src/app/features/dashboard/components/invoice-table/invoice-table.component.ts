import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { DateRange } from '@angular/material/datepicker';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import type { InvoiceData, InvoiceRecord, InvoiceRecordStatus } from '../../models/dashboard.model';
import { DATE_RANGE_DATE_PROVIDERS } from '../date-range-date-adapter';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { DashboardService } from '../../services/dashboard.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';

export type { InvoiceRecord };

@Component({
  selector: 'app-invoice-table',
  standalone: true,
  imports: [
    CommonModule,
    MATERIAL_MODULES,
  ],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invoice-table.component.html',
  styleUrl: './invoice-table.component.scss',
})
export class InvoiceTableComponent {
  private readonly dashboardService = inject(DashboardService);
  private readonly snackbarService = inject(SnackbarService);

  readonly paginator = viewChild(MatPaginator);
  readonly sort = viewChild(MatSort);
  readonly maxDate = new Date();
  readonly dateRangeStart = signal(new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1));
  readonly dateRangeEnd = signal(this.maxDate);

  readonly displayedColumns: string[] = ['invoice', 'amounts', 'invoiceStatus', 'status', 'payment', 'date', 'action'];

  protected readonly rawData = signal<InvoiceRecord[]>([]);
  readonly isLoading = signal(true);
  protected readonly totalRecordsSignal = signal(0);
  readonly totalRecords = computed(() => this.totalRecordsSignal());
  protected readonly currentPage = signal(1);
  protected readonly pageSize = signal(10);
  private readonly searchInput$ = new Subject<string>();
  private searchTerm = '';
  readonly searchInputValue = signal('');

  constructor() {
    this.loadInvoices();

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe((term) => {
        this.searchTerm = term.trim();
        this.currentPage.set(1);
        this.loadInvoices();
      });
  }

  private loadInvoices(): void {
    this.isLoading.set(true);
    this.dashboardService.getInvoices(
      this.currentPage(),
      this.pageSize(),
      'DESC',
      this.dateRangeStart(),
      this.dateRangeEnd(),
      this.searchTerm,
    ).subscribe({
      next: (response) => {
        const transformedData = response.data.map((data) => this.transformInvoiceData(data));
        this.rawData.set(transformedData);
        this.totalRecordsSignal.set(response.pagination.total);
        this.isLoading.set(false);
      },
      error: (error) => {
        console.error('Error loading invoices:', error);
        this.snackbarService.error(getErrorMessage(error, 'Could not load invoices. Please try again.', 'You do not have permission to view invoices.'));
        this.isLoading.set(false);
      },
    });
  }

  private transformInvoiceData(data: InvoiceData): InvoiceRecord {
    const tenantName = data.tenant.name || 'Unknown Tenant';
    const initials = tenantName
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

    const avatarVariants: Array<'primary' | 'secondary' | 'tertiary' | 'error' | 'indigo'> = [
      'primary', 'secondary', 'tertiary', 'error', 'indigo',
    ];
    const avatarVariant = avatarVariants[data.id.charCodeAt(0) % avatarVariants.length];

    const paymentMethod = data.payment?.method || 'N/A';
    const methodVariant = this.getMethodVariant(paymentMethod);

    const status = this.mapPaymentStatus(data.paymentStatus);

    const propertyUnit = data.property.unit && data.property.name
      ? `Unit ${data.property.unit} • ${data.property.name}`
      : data.property.unit || data.property.name || 'Unknown Property';

    return {
      id: data.id,
      initials,
      avatarVariant,
      invoiceNumber: data.invoiceNumber,
      tenant: tenantName,
      propertyUnit,
      total: parseFloat(data.totalAmount),
      amountPaid: parseFloat(data.amountPaid),
      balance: parseFloat(data.balanceDue),
      status,
      invoiceStatus: data.status.toLowerCase() as InvoiceRecordStatus,
      paymentMethod,
      methodVariant,
      reference: data.payment?.reference || 'N/A',
      dateTime: this.formatDateTime(data.dateTime),
    };
  }

  private getMethodVariant(method: string): 'mpesa' | 'rtgs' | 'bank' {
    const lowerMethod = method.toLowerCase();
    if (lowerMethod.includes('mpesa') || lowerMethod.includes('m-pesa')) {
      return 'mpesa';
    }
    if (lowerMethod.includes('rtgs')) {
      return 'rtgs';
    }
    return 'bank';
  }

  private mapPaymentStatus(status: string): 'fully-paid' | 'partially-paid' | 'unpaid' {
    switch (status) {
      case 'PAID':
        return 'fully-paid';
      case 'PARTIALLY_PAID':
        return 'partially-paid';
      default:
        return 'unpaid';
    }
  }

  getInvoiceStatusClass(status: string): string {
    switch (status) {
      case 'paid':
        return 'status-paid';
      case 'overdue':
        return 'status-overdue';
      case 'sent':
      case 'issued':
        return 'status-sent';
      case 'draft':
        return 'status-draft';
      case 'partially_paid':
        return 'status-partially-paid';
      case 'cancelled':
        return 'status-cancelled';
      default:
        return '';
    }
  }

  getInvoiceStatusLabel(status: string): string {
    switch (status) {
      case 'paid':
        return 'PAID';
      case 'overdue':
        return 'OVERDUE';
      case 'sent':
        return 'SENT';
      case 'issued':
        return 'ISSUED';
      case 'draft':
        return 'DRAFT';
      case 'partially_paid':
        return 'PARTIALLY PAID';
      case 'cancelled':
        return 'CANCELLED';
      default:
        return status.toUpperCase().replace(/_/g, ' ');
    }
  }

  getInvoiceStatusIcon(status: string): string {
    switch (status) {
      case 'paid':
        return 'check_circle';
      case 'overdue':
        return 'priority_high';
      case 'sent':
      case 'issued':
        return 'send';
      case 'draft':
        return 'edit';
      case 'partially_paid':
        return 'payments';
      case 'cancelled':
        return 'cancel';
      default:
        return 'help_outline';
    }
  }

  private formatDateTime(date: Date): string {
    const now = new Date();
    const invoiceDate = new Date(date);
    const diffMs = now.getTime() - invoiceDate.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return `Today, ${invoiceDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
    }
    if (diffDays === 1) {
      return `Yesterday, ${invoiceDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
    }
    if (diffDays < 7) {
      return `${diffDays} days ago`;
    }
    return invoiceDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      `, ${invoiceDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
  }

  readonly dataSource = computed(() => {
    const dataSource = new MatTableDataSource(this.rawData());
    const paginatorRef = this.paginator();
    const sortRef = this.sort();

    if (paginatorRef) {
      dataSource.paginator = paginatorRef;
    }
    if (sortRef) {
      dataSource.sort = sortRef;
    }

    return dataSource;
  });

  applyFilter(event: Event): void {
    const filterValue = (event.target as HTMLInputElement).value;
    this.searchInputValue.set(filterValue);
    this.searchInput$.next(filterValue);
  }

  clearSearch(input: HTMLInputElement): void {
    input.value = '';
    this.searchInputValue.set('');
    this.searchInput$.next('');
  }

  onDateRangeChange(range: DateRange<Date> | null): void {
    const start = range?.start;
    const end = range?.end;

    if (start && end) {
      this.dateRangeStart.set(start);
      this.dateRangeEnd.set(end);
      this.currentPage.set(1);
      this.loadInvoices();
    }
  }
}
