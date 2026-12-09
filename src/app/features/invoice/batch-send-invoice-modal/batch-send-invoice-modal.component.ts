import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { DATE_RANGE_DATE_PROVIDERS } from '@app/features/dashboard/components/date-range-date-adapter';
import type { Invoice, InvoiceDeliveryChannel } from '../models/invoice.model';
import { InvoiceService } from '../services/invoice.service';

type DeliveryMethod = 'EMAIL' | 'SMS' | 'BOTH';

@Component({
  selector: 'app-batch-send-invoice-modal',
  standalone: true,
  imports: [CdkTrapFocus, ...MATERIAL_MODULES],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './batch-send-invoice-modal.component.html',
  styleUrl: './batch-send-invoice-modal.component.scss',
})
export class BatchSendInvoiceModalComponent {
  private readonly invoiceService = inject(InvoiceService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);

  readonly invoices = input.required<Invoice[]>();
  readonly closed = output<void>();
  readonly invoicesSent = output<void>();

  readonly deliveryMethod = signal<DeliveryMethod>('BOTH');
  readonly searchQuery = signal('');
  readonly maxDate = new Date();
  readonly dateRangeStart = signal(new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1));
  readonly dateRangeEnd = signal(this.maxDate);
  readonly selectedInvoiceIds = signal<string[]>([]);
  readonly isSending = signal(false);

  readonly hasInvalidDateRange = computed(() =>
    this.dateRangeStart().getTime() > this.dateRangeEnd().getTime(),
  );

  readonly matchingInvoices = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const fromDate = this.formatDateForFilter(this.dateRangeStart());
    const toDate = this.formatDateForFilter(this.dateRangeEnd());
    const selectedIds = new Set(this.selectedInvoiceIds());
    if (this.hasInvalidDateRange()) return [];

    return this.invoices().filter((invoice) =>
      !selectedIds.has(invoice.id) &&
      (!query || [invoice.invoiceNumber, invoice.tenant, invoice.propertyUnit]
        .some((value) => value.toLowerCase().includes(query))) &&
      invoice.issueDateISO >= fromDate && invoice.issueDateISO <= toDate,
    );
  });

  readonly selectedInvoices = computed(() => {
    const selectedIds = new Set(this.selectedInvoiceIds());
    return this.invoices().filter((invoice) => selectedIds.has(invoice.id));
  });

  readonly hasInvalidRecipients = computed(() =>
    this.selectedInvoices().some((invoice) => !this.hasRequiredContact(invoice)),
  );

  setDeliveryMethod(method: DeliveryMethod): void {
    this.deliveryMethod.set(method);
  }

  isSelected(invoiceId: string): boolean {
    return this.selectedInvoiceIds().includes(invoiceId);
  }

  toggleInvoice(invoiceId: string): void {
    this.selectedInvoiceIds.update((ids) =>
      ids.includes(invoiceId) ? ids.filter((id) => id !== invoiceId) : [...ids, invoiceId],
    );
  }

  clearSelection(): void {
    this.selectedInvoiceIds.set([]);
  }

  onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.searchQuery.set(event.target.value);
    }
  }

  updateDateRangeStart(date: Date | null): void {
    if (date) {
      this.dateRangeStart.set(date);
    }
  }

  updateDateRangeEnd(date: Date | null): void {
    if (date) {
      this.dateRangeEnd.set(date);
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

    const channels = this.getSelectedChannels();
    this.isSending.set(true);

    forkJoin(selected.map((invoice) =>
      this.invoiceService.sendInvoice(invoice.id, channels).pipe(
        map(() => ({ invoiceId: invoice.id, sent: true })),
        catchError((error: unknown) => {
          console.error(`Failed to send invoice ${invoice.invoiceNumber}`, error);
          return of({ invoiceId: invoice.id, sent: false });
        }),
      ),
    )).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isSending.set(false)),
    ).subscribe((results) => {
      const sentIds = results.filter((result) => result.sent).map((result) => result.invoiceId);
      const failedCount = results.length - sentIds.length;

      if (sentIds.length) {
        this.invoicesSent.emit();
        this.selectedInvoiceIds.update((ids) => ids.filter((id) => !sentIds.includes(id)));
      }

      if (failedCount) {
        this.snackbarService.error(
          `${sentIds.length} invoice${sentIds.length === 1 ? '' : 's'} sent; ${failedCount} could not be sent.`,
        );
      } else {
        this.snackbarService.success(`${sentIds.length} invoice${sentIds.length === 1 ? '' : 's'} sent successfully.`);
        this.closed.emit();
      }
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

  private formatDateForFilter(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }
}
