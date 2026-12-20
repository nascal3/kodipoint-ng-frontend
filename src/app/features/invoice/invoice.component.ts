import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, ParamMap, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { debounceTime, distinctUntilChanged, skip, Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { InvoiceService } from './services/invoice.service';
import { ReceiptService } from '../receipts/services/receipt.service';
import type { ReceiptApiItem } from '../receipts/models/receipt.model';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { PermissionsService } from '@app/core/services/permissions.service';
import { getErrorMessage, isForbiddenError } from '@app/shared/utils/error-message.util';
import type { Invoice, InvoiceDetails, InvoiceQueryParams, InvoiceSummaryResponse } from './models/invoice.model';
import { CreateInvoiceModalComponent } from './create-invoice-modal/create-invoice-modal.component';
import { CancelAdjustInvoiceModalComponent } from './cancel-adjust-invoice-modal/cancel-adjust-invoice-modal.component';
import { RecordPaymentModalComponent } from './record-payment-modal/record-payment-modal.component';
import { BatchSendInvoiceModalComponent } from './batch-send-invoice-modal/batch-send-invoice-modal.component';

@Component({
  selector: 'app-invoice',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CreateInvoiceModalComponent,
    CancelAdjustInvoiceModalComponent,
    RecordPaymentModalComponent,
    BatchSendInvoiceModalComponent,
    RouterLink,
    ...MATERIAL_MODULES,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invoice.component.html',
  styleUrl: './invoice.component.scss',
})
export class InvoiceComponent {
  private readonly invoiceService = inject(InvoiceService);
  private readonly receiptService = inject(ReceiptService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly permissionsService = inject(PermissionsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly searchInput$ = new Subject<string>();

  readonly invoices = this.invoiceService.getInvoices;
  readonly pagination = this.invoiceService.getPagination;
  readonly invoicesLoading = this.invoiceService.getInvoicesLoading;
  readonly invoiceSummary = signal<InvoiceSummaryResponse['summary'] | null>(null);
  readonly summaryLoading = signal(true);
  readonly summaryAccessDenied = signal(false);

  readonly page = signal(1);
  readonly pageSize = signal(10);

  readonly canReadInvoices = computed(() => this.permissionsService.hasPermission('invoices:read'));
  readonly canWriteInvoices = computed(() => this.permissionsService.hasPermission('invoices:write'));
  readonly canWriteDocuments = computed(() => this.permissionsService.hasPermission('documents:write'));
  readonly canReadDocuments = computed(() => this.permissionsService.hasPermission('documents:read'));
  readonly canWriteReceipts = computed(() => this.permissionsService.hasPermission('receipts:write'));

  constructor() {
    this.permissionsService.loadPermissions().subscribe({
      error: (error) => console.error('Failed to load permissions:', error),
    });

    this.applyQueryParams(this.route.snapshot.queryParamMap);

    this.loadInvoiceSummary();
    this.loadInvoices();

    this.route.queryParamMap
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        if (this.applyQueryParams(params)) {
          this.page.set(1);
          this.loadInvoices();
        }
      });

    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged())
      .subscribe(() => {
        this.page.set(1);
        this.loadInvoices();
      });

    effect(() => {
      const invoice = this.selectedInvoice();
      this.invoiceReceipts.set([]);
      if (invoice && invoice.amountPaid > 0) {
        this.loadInvoiceReceipts(invoice.id);
      }
    });
  }

  private loadInvoiceReceipts(invoiceId: string): void {
    this.receiptService
      .getReceiptList({ invoiceId, page: 1, limit: 100 })
      .subscribe({
        next: (response) => this.invoiceReceipts.set(response.data),
        error: (error) => {
          console.error('Failed to load invoice receipts', error);
          this.snackbarService.error(getErrorMessage(error, 'Could not load invoice receipts.', 'You do not have permission to view receipts.'));
        },
      });
  }

  private loadInvoiceSummary(): void {
    const now = new Date();
    const fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const toDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    this.summaryLoading.set(true);
    this.summaryAccessDenied.set(false);
    this.invoiceService.getInvoiceSummary(fromDate, toDate).subscribe({
      next: (response) => {
        this.invoiceSummary.set(response.summary);
        this.summaryLoading.set(false);
      },
      error: (error) => {
        console.error('Failed to load invoice summary', error);
        this.snackbarService.error(getErrorMessage(error, 'Could not load the invoice summary.', 'You do not have permission to view invoice reports.'));
        this.summaryAccessDenied.set(isForbiddenError(error));
        this.summaryLoading.set(false);
      },
    });
  }

  private buildQueryParams(): InvoiceQueryParams {
    const filter = this.selectedFilter();

    return {
      status: filter === 'all' ? undefined : filter,
      search: this.searchQuery().trim() || undefined,
      page: this.page(),
      limit: this.pageSize(),
      sortBy: 'createdAt',
      sortOrder: 'DESC',
    };
  }

  loadInvoices(): void {
    this.invoiceService.loadInvoices(this.buildQueryParams());
  }

  private applyQueryParams(params: ParamMap): boolean {
    const search = params.get('search') ?? '';
    const statusParam = (params.get('status') ?? '').toUpperCase();
    const status = this.filterOptions.some((option) => option.value === statusParam)
      ? statusParam
      : 'all';
    const changed = search !== this.searchQuery() || status !== this.selectedFilter();
    this.searchQuery.set(search);
    this.selectedFilter.set(status);
    return changed;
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

  readonly selectedInvoiceId = signal(this.invoices()[0]?.id ?? '');
  readonly selectedInvoice = computed<InvoiceDetails | null>(
    () => this.invoiceService.getInvoiceById(this.selectedInvoiceId()) ?? null,
  );
  readonly selectedFilter = signal('all');
  readonly searchQuery = signal('');
  readonly isCreateInvoiceModalOpen = signal(false);
  readonly invoiceReceipts = signal<ReceiptApiItem[]>([]);
  readonly isCancelAdjustInvoiceModalOpen = signal(false);
  readonly isRecordPaymentModalOpen = signal(false);
  readonly isBatchSendModalOpen = signal(false);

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
    this.selectedInvoiceId.set(invoice.id);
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
    this.isBatchSendModalOpen.set(true);
  }

  closeBatchSendModal(): void {
    this.isBatchSendModalOpen.set(false);
  }

  onBatchInvoicesSent(): void {
    this.loadInvoices();
  }

  recordPayment(invoiceId: string): void {
    const invoice = this.invoiceService.getInvoiceById(invoiceId);
    if (!invoice) {
      this.snackbarService.error('Could not load the selected invoice. Please refresh and try again.');
      return;
    }

    this.selectedInvoiceId.set(invoiceId);
    this.isRecordPaymentModalOpen.set(true);
  }

  closeRecordPaymentModal(): void {
    this.isRecordPaymentModalOpen.set(false);
  }

  onPaymentRecorded(): void {
    this.closeRecordPaymentModal();
    this.loadInvoices();
    this.loadInvoiceSummary();
  }

  resendAlert(invoiceId: string): void {
    this.invoiceService.resendAlert(invoiceId).subscribe({
      next: () => this.snackbarService.success('Invoice alert sent via SMS and email.'),
      error: (error) => this.snackbarService.error(getErrorMessage(error, 'Could not resend the invoice alert. Please try again.', 'You do not have permission to send invoice alerts.')),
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

    this.selectedInvoiceId.set(invoice.id);
    this.isCancelAdjustInvoiceModalOpen.set(true);
  }

  closeCancelAdjustInvoiceModal(): void {
    this.isCancelAdjustInvoiceModalOpen.set(false);
  }

  onInvoiceChanged(): void {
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
