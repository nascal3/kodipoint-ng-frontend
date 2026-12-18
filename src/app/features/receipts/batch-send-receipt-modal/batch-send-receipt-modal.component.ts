import { CdkTrapFocus } from '@angular/cdk/a11y';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { InfiniteScrollDirective } from 'ngx-infinite-scroll';
import { DATE_RANGE_DATE_PROVIDERS } from '@app/features/dashboard/components/date-range-date-adapter';
import type { Receipt, ReceiptDeliveryChannel } from '../models/receipt.model';
import { ReceiptService } from '../services/receipt.service';

type DeliveryMethod = 'EMAIL' | 'SMS' | 'BOTH';

@Component({
  selector: 'app-batch-send-receipt-modal',
  standalone: true,
  imports: [CdkTrapFocus, DatePipe, InfiniteScrollDirective, ...MATERIAL_MODULES],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './batch-send-receipt-modal.component.html',
  styleUrl: './batch-send-receipt-modal.component.scss',
})
export class BatchSendReceiptModalComponent {
  private readonly receiptService = inject(ReceiptService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);

  readonly closed = output<void>();
  readonly receiptsSent = output<void>();

  private readonly searchInput$ = new Subject<string>();

  readonly deliveryMethod = signal<DeliveryMethod>('BOTH');
  readonly searchQuery = signal('');
  readonly maxDate = new Date();
  readonly dateRangeStart = signal(new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1));
  readonly dateRangeEnd = signal(this.maxDate);
  readonly receipts = signal<Receipt[]>([]);
  readonly selectedReceipts = signal<Receipt[]>([]);
  readonly isLoadingReceipts = signal(false);
  readonly isSending = signal(false);
  private page = 1;
  readonly hasMoreReceipts = signal(false);

  constructor() {
    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadMatchingReceipts());

    this.loadMatchingReceipts();
  }

  readonly hasInvalidDateRange = computed(() =>
    this.dateRangeStart().getTime() > this.dateRangeEnd().getTime(),
  );

  readonly matchingReceipts = computed(() => {
    const selectedIds = new Set(this.selectedReceipts().map((receipt) => receipt.id));
    return this.receipts().filter((receipt) => !selectedIds.has(receipt.id));
  });

  readonly hasInvalidRecipients = computed(() =>
    this.selectedReceipts().some((receipt) => !this.hasRequiredContact(receipt)),
  );

  setDeliveryMethod(method: DeliveryMethod): void {
    this.deliveryMethod.set(method);
  }

  isSelected(receiptId: string): boolean {
    return this.selectedReceipts().some((receipt) => receipt.id === receiptId);
  }

  toggleReceipt(receipt: Receipt): void {
    this.selectedReceipts.update((selected) =>
      selected.some((item) => item.id === receipt.id)
        ? selected.filter((item) => item.id !== receipt.id)
        : [...selected, receipt],
    );
  }

  clearSelection(): void {
    this.selectedReceipts.set([]);
  }

  onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.searchQuery.set(event.target.value);
      this.searchInput$.next(event.target.value);
    }
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.searchInput$.next('');
  }

  updateDateRangeStart(date: Date | null): void {
    if (date) {
      this.dateRangeStart.set(date);
      this.loadMatchingReceipts();
    }
  }

  updateDateRangeEnd(date: Date | null): void {
    if (date) {
      this.dateRangeEnd.set(date);
      this.loadMatchingReceipts();
    }
  }

  getAllocationLabel(receipt: Receipt): string {
    return receipt.allocationStatus === 'partial' ? 'Partially Paid' : 'Allocated';
  }

  getAllocationBadgeClass(receipt: Receipt): string {
    return receipt.allocationStatus === 'partial' ? 'status-issued' : 'status-paid';
  }

  formatAmount(amount: number): string {
    return new Intl.NumberFormat('en-KE', {
      maximumFractionDigits: 0,
      useGrouping: true,
    }).format(Number(amount) || 0);
  }

  close(): void {
    if (!this.isSending()) this.closed.emit();
  }

  sendSelectedReceipts(): void {
    const selected = this.selectedReceipts();
    if (!selected.length || this.isSending() || this.hasInvalidRecipients()) return;

    this.isSending.set(true);
    this.receiptService.bulkSendReceipts(
      selected.map((receipt) => receipt.id),
      this.getSelectedChannels(),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isSending.set(false)),
    ).subscribe({
      next: (response) => {
        response.results.forEach((result) => {
          Object.entries(result.channels).forEach(([channel, status]) => {
            if (status !== 'QUEUED') {
              console.warn(`Receipt ${result.receiptId}: ${channel} delivery failed: ${status}`);
            }
          });
        });

        const sentIds = new Set(
          response.results
            .filter((result) => Object.values(result.channels).includes('QUEUED'))
            .map((result) => result.receiptId),
        );

        if (sentIds.size) {
          this.receiptsSent.emit();
          this.selectedReceipts.update((receipts) =>
            receipts.filter((receipt) => !sentIds.has(receipt.id)),
          );
        }

        if (response.failed) {
          response.errors.forEach((error) =>
            console.warn(`Receipt ${error.receiptId} failed to send: ${error.error}`),
          );
          this.snackbarService.error(
            `${response.successful} receipt${response.successful === 1 ? '' : 's'} queued; ${response.failed} could not be sent.`,
          );
        } else {
          this.snackbarService.success(`${response.successful} receipt${response.successful === 1 ? '' : 's'} queued for delivery.`);
          this.closed.emit();
        }
      },
      error: (error) => {
        console.error('Failed to queue receipt deliveries', error);
        this.snackbarService.error(getErrorMessage(error, 'Could not queue the selected receipts. Please try again.', 'You do not have permission to send receipts.'));
      },
    });
  }

  private getSelectedChannels(): ReceiptDeliveryChannel[] {
    switch (this.deliveryMethod()) {
      case 'EMAIL':
        return ['EMAIL'];
      case 'SMS':
        return ['SMS'];
      case 'BOTH':
        return ['EMAIL', 'SMS'];
    }
  }

  private hasRequiredContact(receipt: Receipt): boolean {
    if (this.deliveryMethod() === 'EMAIL') return Boolean(receipt.email);
    if (this.deliveryMethod() === 'SMS') return Boolean(receipt.phone);
    return Boolean(receipt.email && receipt.phone);
  }

  onScrolled(): void {
    if (!this.isLoadingReceipts() && this.hasMoreReceipts()) {
      this.loadMatchingReceipts(true);
    }
  }

  private loadMatchingReceipts(append = false): void {
    if (this.hasInvalidDateRange()) {
      this.receipts.set([]);
      this.hasMoreReceipts.set(false);
      return;
    }

    const nextPage = append ? this.page + 1 : 1;
    this.isLoadingReceipts.set(true);
    this.receiptService.getReceiptPage({
      fromDate: this.formatDateForFilter(this.dateRangeStart()),
      toDate: this.formatDateForFilter(this.dateRangeEnd()),
      search: this.searchQuery().trim() || undefined,
      page: nextPage,
      limit: 20,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isLoadingReceipts.set(false)),
    ).subscribe({
      next: ({ receipts, pagination }) => {
        this.receipts.update((current) => append ? [...current, ...receipts] : receipts);
        this.page = pagination.page;
        this.hasMoreReceipts.set(pagination.hasNextPage);
      },
      error: (error) => {
        console.error('Failed to load receipts', error);
        this.receipts.set([]);
        this.hasMoreReceipts.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load receipts. Please try again.', 'You do not have permission to view receipts.'));
      },
    });
  }

  private formatDateForFilter(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }
}
