import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageEvent } from '@angular/material/paginator';
import { debounceTime, finalize, Subject } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { TenantItem, TenantDocument, TenantDocumentsResponse } from '../models/tenants.interface';
import { TenantsService } from '../services/tenants.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-tenant-document-history',
  standalone: true,
  imports: [CdkTrapFocus, CommonModule, FormsModule, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tenant-document-history.component.html',
  styleUrl: './tenant-document-history.component.scss',
})
export class TenantDocumentHistoryComponent implements OnInit {
  readonly tenant = input.required<TenantItem>();
  readonly closed = output<void>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly tenantsService = inject(TenantsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly documentNumberChanges = new Subject<void>();

  readonly tenantDocuments = signal<TenantDocumentsResponse | null>(null);
  readonly selectedInvoice = signal<TenantDocument | null>(null);
  readonly selectedReceipt = signal<TenantDocument | null>(null);
  readonly invoiceLineItems = signal<TenantDocument['invoiceItems']>([]);
  readonly invoiceLineItemsLoading = signal(false);
  readonly invoiceLineItemsError = signal('');
  readonly documentsLoading = signal(false);
  readonly documentsError = signal('');
  readonly documentTypeFilter = signal('ALL');
  readonly documentNumberFilter = signal('');
  readonly documentsFromDate = signal('2026-12-01');
  readonly documentsToDate = signal('2026-12-31');
  readonly documentsPageSize = signal(10);
  readonly documentColumns = ['issuedAt', 'documentType', 'documentNumber', 'description', 'amount', 'status', 'actions'];

  ngOnInit(): void {
    this.documentNumberChanges
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadTenantDocuments(1));
    this.loadTenantDocuments();
  }

  onDocumentNumberChange(value: string): void {
    this.documentNumberFilter.set(value);
    this.documentNumberChanges.next();
  }

  loadTenantDocuments(page = 1): void {
    this.documentsLoading.set(true);
    this.documentsError.set('');
    this.tenantDocuments.set(null);
    this.tenantsService.getTenantDocuments(this.tenant().id, {
      documentType: this.documentTypeFilter(),
      documentNumber: this.documentNumberFilter().trim(),
      fromDate: this.documentsFromDate(),
      toDate: this.documentsToDate(),
      page,
      limit: this.documentsPageSize(),
    })
      .pipe(finalize(() => this.documentsLoading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => this.tenantDocuments.set(response),
        error: (error: unknown) => {
          console.error('Failed to load tenant documents:', error);
          const message = getErrorMessage(error, 'Unable to load transaction documents. Please try again.', 'You do not have permission to view tenant documents.');
          this.documentsError.set(message);
          this.snackbarService.error(message);
        },
      });
  }

  onDocumentsPageChange(event: PageEvent): void {
    this.documentsPageSize.set(event.pageSize);
    this.loadTenantDocuments(event.pageIndex + 1);
  }

  documentsDateRangeStart(): Date | null {
    return this.documentsFromDate() ? this.parseCalendarDate(this.documentsFromDate()) : null;
  }

  documentsDateRangeEnd(): Date | null {
    return this.documentsToDate() ? this.parseCalendarDate(this.documentsToDate()) : null;
  }

  updateDocumentsFromDate(date: Date | null): void {
    this.documentsFromDate.set(date ? this.formatIsoDate(date) : '');
    this.loadDocumentsWhenDateRangeIsComplete();
  }

  updateDocumentsToDate(date: Date | null): void {
    this.documentsToDate.set(date ? this.formatIsoDate(date) : '');
    this.loadDocumentsWhenDateRangeIsComplete();
  }

  private loadDocumentsWhenDateRangeIsComplete(): void {
    if (this.documentsFromDate() && this.documentsToDate()) {
      this.loadTenantDocuments(1);
    }
  }

  getInitials(name: string): string {
    const parts = name.trim().split(' ');
    return parts.length === 1
      ? parts[0].charAt(0).toUpperCase()
      : (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  getDocumentStatusClass(status: string): string {
    return `document-status-${status.toLowerCase().replace(/[^a-z0-9-]/g, '-')}`;
  }

  formatDocumentAmount(amount: string | number, currency = 'KES'): string {
    const value = Number(amount);
    if (!Number.isFinite(value)) return `${currency} ${amount}`;
    return new Intl.NumberFormat('en-KE', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  }

  formatDocumentDate(value: string): string {
    const date = this.parseCalendarDate(value);
    return date
      ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
      : 'N/A';
  }

  formatDocumentDateTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'N/A';
    const datePart = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
    const timePart = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date).toUpperCase();
    return `${datePart} · ${timePart}`;
  }

  getInvoiceSettlementLabel(invoice: TenantDocument): string {
    const status = invoice.status.toLowerCase();
    if (status === 'paid' || status === 'settled') return 'Settled';
    return invoice.dueDate ? `Due ${this.formatDocumentDate(invoice.dueDate)}` : 'Not specified';
  }

  getInvoiceBalanceDue(invoice: TenantDocument): string {
    const status = invoice.status.toLowerCase();
    return status === 'paid' || status === 'settled' ? '0' : invoice.amount;
  }

  openInvoicePreview(invoice: TenantDocument): void {
    this.selectedInvoice.set(invoice);
    this.invoiceLineItems.set(invoice.invoiceItems ?? []);
    this.invoiceLineItemsError.set('');
    if (invoice.invoiceItems?.length) return;

    this.invoiceLineItemsLoading.set(true);
    this.tenantsService.getInvoiceLineItems(invoice.id)
      .pipe(finalize(() => this.invoiceLineItemsLoading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (this.selectedInvoice()?.id === invoice.id) {
            this.invoiceLineItems.set(response.items ?? []);
          }
        },
        error: (error: unknown) => {
          console.error(`Failed to load line items for invoice ${invoice.documentNumber}:`, error);
          if (this.selectedInvoice()?.id === invoice.id) {
            const message = getErrorMessage(error, 'Unable to load invoice line items. Please try again.', 'You do not have permission to view invoice details.');
            this.invoiceLineItemsError.set(message);
            this.snackbarService.error(message);
          }
        },
      });
  }

  closeInvoicePreview(): void {
    this.selectedInvoice.set(null);
    this.invoiceLineItems.set([]);
    this.invoiceLineItemsError.set('');
  }

  formatPaymentMethod(paymentMethod?: string): string {
    if (!paymentMethod) return 'Not specified';
    return paymentMethod
      .toLowerCase()
      .split(/[_\s]+/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  openReceiptPreview(receipt: TenantDocument): void {
    this.selectedReceipt.set(receipt);
  }

  closeReceiptPreview(): void {
    this.selectedReceipt.set(null);
  }

  readonly downloadingDocumentId = signal<string | null>(null);

  downloadDocument(doc: TenantDocument): void {
    if (this.downloadingDocumentId()) return;
    this.downloadingDocumentId.set(doc.id);
    this.tenantsService.downloadDocumentPdf(doc)
      .pipe(finalize(() => this.downloadingDocumentId.set(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `${doc.documentNumber.replace(/^#/, '')}.pdf`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 0);
        },
        error: (error: unknown) => {
          console.error('Failed to download document PDF:', error);
          this.snackbarService.error(getErrorMessage(error, `Unable to download ${doc.documentNumber}. Please try again.`, 'You do not have permission to download documents.'));
        },
      });
  }

  getDocumentUrl(path: string): string {
    return new URL(path, environment.apiUrl).toString();
  }

  private formatIsoDate(date: Date): string {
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
    if (isoDate && this.formatIsoDate(calendarDate) !== `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`) return null;
    return calendarDate;
  }
}
