import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { InvoiceService } from './services/invoice.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import type { Invoice, InvoiceDetails, InvoiceQueryParams, InvoiceSummaryResponse } from './models/invoice.model';
import { CreateInvoiceModalComponent } from './create-invoice-modal/create-invoice-modal.component';
import { CancelAdjustInvoiceModalComponent } from './cancel-adjust-invoice-modal/cancel-adjust-invoice-modal.component';

@Component({
  selector: 'app-invoice',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CreateInvoiceModalComponent,
    CancelAdjustInvoiceModalComponent,
    ...MATERIAL_MODULES,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invoice.component.html',
  styleUrl: './invoice.component.scss',
})
export class InvoiceComponent {
  private readonly invoiceService = inject(InvoiceService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly searchInput$ = new Subject<string>();

  readonly invoices = this.invoiceService.getInvoices;
  readonly pagination = this.invoiceService.getPagination;
  readonly invoicesLoading = this.invoiceService.getInvoicesLoading;
  readonly invoiceSummary = signal<InvoiceSummaryResponse['summary'] | null>(null);
  readonly summaryLoading = signal(true);

  readonly page = signal(1);
  readonly pageSize = signal(10);

  constructor() {
    this.loadInvoiceSummary();
    this.loadInvoices();

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe(() => {
        this.page.set(1);
        this.loadInvoices();
      });
  }

  private loadInvoiceSummary(): void {
    const now = new Date();
    const fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const toDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    this.summaryLoading.set(true);
    this.invoiceService.getInvoiceSummary(fromDate, toDate).subscribe({
      next: (response) => {
        this.invoiceSummary.set(response.summary);
        this.summaryLoading.set(false);
      },
      error: (error) => {
        console.error('Failed to load invoice summary', error);
        this.summaryLoading.set(false);
      },
    });
  }

  private formatQueryDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private buildQueryParams(): InvoiceQueryParams {
    const now = new Date();
    const fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const toDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const filter = this.selectedFilter();

    return {
      status: filter === 'all' ? undefined : filter,
      invoiceNumber: this.searchQuery().trim() || undefined,
      fromDate: this.formatQueryDate(fromDate),
      toDate: this.formatQueryDate(toDate),
      page: this.page(),
      limit: this.pageSize(),
    };
  }

  loadInvoices(): void {
    this.invoiceService.loadInvoices(this.buildQueryParams());
  }

  onFilterChange(value: string): void {
    this.selectedFilter.set(value);
    this.page.set(1);
    this.loadInvoices();
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.searchInput$.next(value);
  }

  onPageChange(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.pageSize.set(event.pageSize);
    this.loadInvoices();
  }

  readonly selectedInvoice = signal<InvoiceDetails | null>(
    this.invoiceService.getInvoiceById(this.invoices()[0]?.id ?? '') ?? null,
  );
  readonly selectedFilter = signal('all');
  readonly searchQuery = signal('');
  readonly isCreateInvoiceModalOpen = signal(false);
  readonly isCancelAdjustInvoiceModalOpen = signal(false);

  readonly filterOptions = [
    { label: 'All', value: 'all' },
    { label: 'Draft', value: 'DRAFT' },
    { label: 'Issued', value: 'ISSUED' },
    { label: 'Paid', value: 'PAID' },
    { label: 'Partially Paid', value: 'PARTIALLY_PAID' },
    { label: 'Overdue', value: 'OVERDUE' },
    { label: 'Cancelled', value: 'CANCELLED' },
  ];

  displayedColumns: string[] = [
    'invoiceNumber',
    'tenantProperty',
    'dueDate',
    'amount',
    'status',
    'delivery',
  ];


  selectInvoice(invoice: Invoice): void {
    const details = this.invoiceService.getInvoiceById(invoice.id);
    this.selectedInvoice.set(details || null);
  }

  getStatusClass(status: string): string {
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

  getStatusLabel(status: string): string {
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

  getStatusIcon(status: string): string {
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

  createInvoice(): void {
    this.isCreateInvoiceModalOpen.set(true);
  }

  closeCreateInvoiceModal(): void {
    this.isCreateInvoiceModalOpen.set(false);
  }

  onInvoiceCreated(): void {
    this.closeCreateInvoiceModal();
    this.loadInvoices();
    this.loadInvoiceSummary();
  }

  batchSend(): void {
    this.invoiceService.batchSend();
  }

  recordPayment(invoiceId: string): void {
    this.invoiceService.recordPayment(invoiceId);
  }

  resendAlert(invoiceId: string): void {
    this.invoiceService.resendAlert(invoiceId).subscribe({
      next: () => this.snackbarService.success('Invoice alert sent via SMS and email.'),
      error: () => this.snackbarService.error('Could not resend the invoice alert. Please try again.'),
    });
  }

  exportPDF(invoice: InvoiceDetails): void {
    this.invoiceService.exportPDF(invoice);
  }

  cancelOrAdjust(invoiceId: string): void {
    const invoice = this.invoiceService.getInvoiceById(invoiceId);
    if (!invoice) {
      this.snackbarService.error('Could not load the selected invoice. Please refresh and try again.');
      return;
    }

    this.selectedInvoice.set(invoice);
    this.isCancelAdjustInvoiceModalOpen.set(true);
  }

  closeCancelAdjustInvoiceModal(): void {
    this.isCancelAdjustInvoiceModalOpen.set(false);
  }

  onInvoiceChanged(): void {
    const invoice = this.selectedInvoice();
    if (invoice) {
      this.selectedInvoice.set(this.invoiceService.getInvoiceById(invoice.id) ?? invoice);
    }
    this.loadInvoices();
    this.loadInvoiceSummary();
  }

  get filteredInvoices() {
    const invoices = this.invoices();
    const filter = this.selectedFilter();
    const search = this.searchQuery().toLowerCase();

    return invoices.filter(invoice => {
      const matchesFilter =
        filter === 'all' ||
        invoice.status === filter.toLowerCase().replace(/ /g, '_');

      const matchesSearch =
        invoice.tenant.toLowerCase().includes(search) ||
        invoice.invoiceNumber.toLowerCase().includes(search) ||
        invoice.propertyUnit.toLowerCase().includes(search);

      return matchesFilter && matchesSearch;
    });
  }

  refreshTableData() {
    this.loadInvoices();
  }

  get unpaidPercentage(): number {
    const summary = this.invoiceSummary();
    if (!summary) return 0;
    const totalInvoiced = Number(summary.totalInvoiced);
    return totalInvoiced > 0 ? (Number(summary.totalUnpaid) / totalInvoiced) * 100 : 0;
  }

  formatAmount(amount: number | string = 0): string {
    return new Intl.NumberFormat('en-KE', {
      maximumFractionDigits: 0,
      useGrouping: true,
    }).format(Number(amount));
  }
}
