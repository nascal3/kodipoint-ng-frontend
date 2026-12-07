import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { RouterLink } from '@angular/router';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { DATE_RANGE_DATE_PROVIDERS } from '../dashboard/components/date-range-date-adapter';
import { ReceiptService } from './services/receipt.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import type { Receipt } from './models/receipt.model';

@Component({
  selector: 'app-receipts',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ...MATERIAL_MODULES,
    RouterLink,
  ],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receipts.component.html',
  styleUrl: './receipts.component.scss',
})
export class ReceiptsComponent {
  private readonly receiptService = inject(ReceiptService);
  private readonly snackbar = inject(SnackbarService);

  readonly receipts = this.receiptService.getReceipts;
  readonly pagination = this.receiptService.getPagination;
  readonly receiptsLoading = this.receiptService.getReceiptsLoading;

  readonly maxDate = new Date();
  readonly dateRangeStart = signal(new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1));
  readonly dateRangeEnd = signal(this.maxDate);
  readonly selectedFilter = signal('all');
  readonly searchQuery = signal('');
  readonly selectedReceipt = signal<Receipt | null>(null);
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly resendingReceipt = signal(false);

  readonly filterOptions = [
    { value: 'all', label: 'All Payments' },
    { value: 'allocated', label: 'Allocated' },
    { value: 'partial', label: 'Partial' },
  ];
  readonly displayedColumns = [
    'receipt',
    'tenant',
    'channel',
    'timestamp',
    'amount',
    'allocation',
  ];

  readonly filteredReceipts = computed(() => {
    const receipts = this.receipts();
    const filter = this.selectedFilter();
    const query = this.searchQuery().trim().toLowerCase();
    const start = this.parseFilterDate(this.formatDateForFilter(this.dateRangeStart()));
    const end = this.endOfDate(this.parseFilterDate(this.formatDateForFilter(this.dateRangeEnd())));

    return receipts.filter((receipt) => {
      const receiptDate = new Date(receipt.timestamp);
      const matchesFilter = filter === 'all' || receipt.allocationStatus === filter;
      const matchesDate = receiptDate >= start && receiptDate <= end;
      const matchesSearch =
        !query ||
        `${receipt.tenant} ${receipt.receiptNumber} ${receipt.transactionReference} ${receipt.unit} ${receipt.property}`
          .toLowerCase()
          .includes(query);

      return matchesFilter && matchesDate && matchesSearch;
    });
  });

  constructor() {
    effect(() => {
      const list = this.receipts();
      if (list.length > 0 && !list.some((receipt) => receipt.id === this.selectedReceipt()?.id)) {
        this.selectedReceipt.set(list[0]);
      }
    });
    this.loadReceipts();
  }

  loadReceipts(): void {
    this.receiptService.loadReceipts({
      fromDate: this.formatDateForFilter(this.dateRangeStart()),
      toDate: this.formatDateForFilter(this.dateRangeEnd()),
      page: this.page(),
      limit: this.pageSize(),
    });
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
      },
      error: (error) => {
        this.resendingReceipt.set(false);
        console.error('Failed to resend receipt', error);
        this.snackbar.error('Failed to resend the receipt. Please try again.');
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

  get filteredCount(): number {
    return this.filteredReceipts().length;
  }

  get allocationFilterLabel(): string {
    const option = this.filterOptions.find(item => item.value === this.selectedFilter());
    return `${option?.label ?? 'All Payments'} (${this.filteredCount})`;
  }
}
