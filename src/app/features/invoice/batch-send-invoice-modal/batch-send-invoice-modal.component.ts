import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { InfiniteScrollDirective } from 'ngx-infinite-scroll';
import { DATE_RANGE_DATE_PROVIDERS } from '@app/features/dashboard/components/date-range-date-adapter';
import type { Invoice, InvoiceDeliveryChannel } from '../models/invoice.model';
import { InvoiceService } from '../services/invoice.service';

type DeliveryMethod = 'EMAIL' | 'SMS' | 'BOTH';

@Component({
  selector: 'app-batch-send-invoice-modal',
  standalone: true,
  imports: [CdkTrapFocus, InfiniteScrollDirective, ...MATERIAL_MODULES],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './batch-send-invoice-modal.component.html',
  styleUrl: './batch-send-invoice-modal.component.scss',
})
export class BatchSendInvoiceModalComponent {
  private readonly invoiceService = inject(InvoiceService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);

  readonly closed = output<void>();
  readonly invoicesSent = output<void>();

  private readonly searchInput$ = new Subject<string>();

  readonly deliveryMethod = signal<DeliveryMethod>('BOTH');
  readonly searchQuery = signal('');
  readonly maxDate = new Date();
  readonly dateRangeStart = signal(new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1));
  readonly dateRangeEnd = signal(this.maxDate);
  readonly invoices = signal<Invoice[]>([]);
  readonly selectedInvoices = signal<Invoice[]>([]);
  readonly isLoadingInvoices = signal(false);
  readonly isSending = signal(false);
  private page = 1;
  readonly hasMoreInvoices = signal(false);

  constructor() {
    this.searchInput$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadMatchingInvoices());

    this.loadMatchingInvoices();
  }

  readonly hasInvalidDateRange = computed(() =>
    this.dateRangeStart().getTime() > this.dateRangeEnd().getTime(),
  );

  readonly matchingInvoices = computed(() => {
    const selectedIds = new Set(this.selectedInvoices().map((invoice) => invoice.id));
    return this.invoices().filter((invoice) => !selectedIds.has(invoice.id));
  });

  readonly hasInvalidRecipients = computed(() =>
    this.selectedInvoices().some((invoice) => !this.hasRequiredContact(invoice)),
  );

  setDeliveryMethod(method: DeliveryMethod): void {
    this.deliveryMethod.set(method);
  }

  isSelected(invoiceId: string): boolean {
    return this.selectedInvoices().some((invoice) => invoice.id === invoiceId);
  }

  toggleInvoice(invoice: Invoice): void {
    this.selectedInvoices.update((selected) =>
      selected.some((item) => item.id === invoice.id)
        ? selected.filter((item) => item.id !== invoice.id)
        : [...selected, invoice],
    );
  }

  clearSelection(): void {
    this.selectedInvoices.set([]);
  }

  onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.searchQuery.set(event.target.value);
      this.searchInput$.next(event.target.value);
    }
  }

  updateDateRangeStart(date: Date | null): void {
    if (date) {
      this.dateRangeStart.set(date);
      this.loadMatchingInvoices();
    }
  }

  updateDateRangeEnd(date: Date | null): void {
    if (date) {
      this.dateRangeEnd.set(date);
      this.loadMatchingInvoices();
    }
  }

  getStatusLabel(status: string): string {
    return status.toUpperCase().replace(/_/g, ' ');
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

  sendSelectedInvoices(): void {
    const selected = this.selectedInvoices();
    if (!selected.length || this.isSending() || this.hasInvalidRecipients()) return;

    this.isSending.set(true);
    this.invoiceService.bulkSendInvoices(
      selected.map((invoice) => invoice.id),
      this.getSelectedChannels(),
    ).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isSending.set(false)),
    ).subscribe({
      next: (response) => {
        const sentIds = new Set(response.results.map((result) => result.invoiceId));

        if (sentIds.size) {
          this.invoicesSent.emit();
          this.selectedInvoices.update((invoices) =>
            invoices.filter((invoice) => !sentIds.has(invoice.id)),
          );
        }

        if (response.failed) {
          response.errors.forEach((error) =>
            console.warn(`Invoice ${error.invoiceId} failed to send: ${error.error}`),
          );
          this.snackbarService.error(
            `${response.successful} invoice${response.successful === 1 ? '' : 's'} queued; ${response.failed} could not be sent.`,
          );
        } else {
          this.snackbarService.success(`${response.successful} invoice${response.successful === 1 ? '' : 's'} queued for delivery.`);
          this.closed.emit();
        }
      },
      error: (error) => {
        console.error('Failed to queue invoice deliveries', error);
        this.snackbarService.error(getErrorMessage(error, 'Could not queue the selected invoices. Please try again.', 'You do not have permission to send invoices.'));
      },
    });
  }

  private getSelectedChannels(): InvoiceDeliveryChannel[] {
    switch (this.deliveryMethod()) {
      case 'EMAIL':
        return ['EMAIL'];
      case 'SMS':
        return ['SMS'];
      case 'BOTH':
        return ['EMAIL', 'SMS'];
    }
  }

  private hasRequiredContact(invoice: Invoice): boolean {
    if (this.deliveryMethod() === 'EMAIL') return Boolean(invoice.delivery.email);
    if (this.deliveryMethod() === 'SMS') return Boolean(invoice.delivery.sms);
    return Boolean(invoice.delivery.email && invoice.delivery.sms);
  }

  onScrolled(): void {
    if (!this.isLoadingInvoices() && this.hasMoreInvoices()) {
      this.loadMatchingInvoices(true);
    }
  }

  private loadMatchingInvoices(append = false): void {
    if (this.hasInvalidDateRange()) {
      this.invoices.set([]);
      this.hasMoreInvoices.set(false);
      return;
    }

    const nextPage = append ? this.page + 1 : 1;
    this.isLoadingInvoices.set(true);
    this.invoiceService.fetchInvoices({
      fromDate: this.formatDateForFilter(this.dateRangeStart()),
      toDate: this.formatDateForFilter(this.dateRangeEnd()),
      search: this.searchQuery().trim() || undefined,
      page: nextPage,
      limit: 20,
      sortBy: 'issueDate',
      sortOrder: 'DESC',
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isLoadingInvoices.set(false)),
    ).subscribe({
      next: ({ invoices, pagination }) => {
        this.invoices.update((current) => append ? [...current, ...invoices] : invoices);
        this.page = pagination.page;
        this.hasMoreInvoices.set(pagination.hasNextPage);
      },
      error: (error) => {
        console.error('Failed to load invoices', error);
        this.invoices.set([]);
        this.hasMoreInvoices.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load invoices. Please try again.', 'You do not have permission to view invoices.'));
      },
    });
  }

  private formatDateForFilter(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }
}
