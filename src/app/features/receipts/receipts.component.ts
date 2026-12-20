import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { skip } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { DATE_RANGE_DATE_PROVIDERS } from '../dashboard/components/date-range-date-adapter';
import { ReceiptService } from './services/receipt.service';
import { BatchSendReceiptModalComponent } from './batch-send-receipt-modal/batch-send-receipt-modal.component';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { PermissionsService } from '@app/core/services/permissions.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import type { Receipt } from './models/receipt.model';

@Component({
  selector: 'app-receipts',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ...MATERIAL_MODULES,
    RouterLink,
    BatchSendReceiptModalComponent,
  ],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receipts.component.html',
  styleUrl: './receipts.component.scss',
})
export class ReceiptsComponent {
  private readonly receiptService = inject(ReceiptService);
  private readonly snackbar = inject(SnackbarService);
  private readonly permissionsService = inject(PermissionsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly receipts = this.receiptService.getReceipts;
  readonly pagination = this.receiptService.getPagination;
  readonly receiptsLoading = this.receiptService.getReceiptsLoading;

  readonly maxDate = new Date();
  readonly dateRangeStart = signal(new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1));
  readonly dateRangeEnd = signal(this.maxDate);
  readonly searchQuery = signal('');
  readonly selectedReceipt = signal<Receipt | null>(null);
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly resendingReceipt = signal(false);
  readonly canReadReceipts = computed(() => this.permissionsService.hasPermission('receipts:read'));
  readonly canWriteReceipts = computed(() => this.permissionsService.hasPermission('receipts:write'));
  readonly canWriteDocuments = computed(() => this.permissionsService.hasPermission('documents:write'));
  readonly canReadDocuments = computed(() => this.permissionsService.hasPermission('documents:read'));
  readonly isBatchSendModalOpen = signal(false);
  private readonly linkedSearch = signal<string | null>(null);
  private searchDebounce: ReturnType<typeof setTimeout> | null = null;

  readonly displayedColumns = [
    'receipt',
    'tenant',
    'channel',
    'timestamp',
    'amount',
    'allocation',
  ];

  readonly isLinkedSearch = computed(() => {
    const linked = this.linkedSearch();
    return linked !== null && this.searchQuery() === linked;
  });

  readonly filteredReceipts = computed(() => {
    const receipts = this.receipts();

    if (this.isLinkedSearch()) {
      return receipts;
    }

    const start = this.parseFilterDate(this.formatDateForFilter(this.dateRangeStart()));
    const end = this.endOfDate(this.parseFilterDate(this.formatDateForFilter(this.dateRangeEnd())));

    return receipts.filter((receipt) => {
      const receiptDate = new Date(receipt.timestamp);
      return receiptDate >= start && receiptDate <= end;
    });
  });

  constructor() {
    this.permissionsService.loadPermissions().subscribe({
      error: (error) => console.error('Failed to load permissions:', error),
    });

    const search = this.route.snapshot.queryParamMap.get('search');
    if (search) {
      this.linkedSearch.set(search);
      this.searchQuery.set(search);
    }

    this.route.queryParamMap
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const nextSearch = params.get('search') ?? '';
        this.linkedSearch.set(nextSearch || null);
        if (nextSearch !== this.searchQuery()) {
          this.searchQuery.set(nextSearch);
          this.page.set(1);
          this.loadReceipts();
        }
      });

    this.loadReceipts();
  }

  loadReceipts(): void {
    const linkedSearch = this.isLinkedSearch();
    this.receiptService.loadReceipts({
      fromDate: linkedSearch ? undefined : this.formatDateForFilter(this.dateRangeStart()),
      toDate: linkedSearch ? undefined : this.formatDateForFilter(this.dateRangeEnd()),
      search: this.searchQuery().trim() || undefined,
      page: this.page(),
      limit: this.pageSize(),
    });
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    if (this.searchDebounce) {
      clearTimeout(this.searchDebounce);
    }
    this.searchDebounce = setTimeout(() => {
      this.page.set(1);
      this.loadReceipts();
    }, 400);
  }

  onPageChange(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.pageSize.set(event.pageSize);
    this.loadReceipts();
  }

  selectReceipt(receipt: Receipt): void {
    this.selectedReceipt.set(receipt);
  }

  updateDateRangeStart(date: Date | null): void {
    if (date) {
      this.dateRangeStart.set(date);
      this.page.set(1);
      this.loadReceipts();
    }
  }

  updateDateRangeEnd(date: Date | null): void {
    if (date) {
      this.dateRangeEnd.set(date);
      this.page.set(1);
      this.loadReceipts();
    }
  }

  refreshTableData(): void {
    this.loadReceipts();
  }

  batchSend(): void {
    this.isBatchSendModalOpen.set(true);
  }

  closeBatchSendModal(): void {
    this.isBatchSendModalOpen.set(false);
  }

  onBatchReceiptsSent(): void {
    this.loadReceipts();
  }

  invoiceFilterValue(receipt: Receipt): string {
    return receipt.invoiceNumber.replace(/^#/, '');
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('en-KE', {
      style: 'currency',
      currency: 'KES',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }

  downloadReceiptPdf(): void {
    const receipt = this.selectedReceipt();
    if (receipt) {
      this.receiptService.downloadReceiptPdf(receipt);
    }
  }

  resendReceiptPdf(): void {
    const receipt = this.selectedReceipt();
    if (!receipt || this.resendingReceipt()) {
      return;
    }

    this.resendingReceipt.set(true);
    this.receiptService.resendReceiptPdf(receipt).subscribe({
      next: () => {
        this.resendingReceipt.set(false);
        this.snackbar.success(`Receipt ${receipt.receiptNumber} resent to ${receipt.tenant}.`);
        this.loadReceipts();
      },
      error: (error) => {
        this.resendingReceipt.set(false);
        console.error('Failed to resend receipt', error);
        this.snackbar.error(getErrorMessage(error, 'Failed to resend the receipt. Please try again.', 'You do not have permission to resend receipts.'));
      },
    });
  }

  private endOfDate(date: Date): Date {
    const endOfDate = new Date(date);
    endOfDate.setHours(23, 59, 59, 999);
    return endOfDate;
  }

  private formatDateForFilter(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  private parseFilterDate(date: string): Date {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
}
