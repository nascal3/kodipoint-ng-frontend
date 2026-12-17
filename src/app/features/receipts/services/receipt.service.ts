import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, forkJoin, map, of, shareReplay } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage, isForbiddenError } from '@app/shared/utils/error-message.util';
import type {
  BulkSendReceiptsResponse,
  Receipt,
  ReceiptAllocationApiItem,
  ReceiptApiItem,
  ReceiptDeliveryChannel,
  ReceiptListResponse,
  ReceiptPaymentMethod,
  ReceiptQueryParams,
} from '../models/receipt.model';

const PAYMENT_METHOD_LABELS: Record<ReceiptPaymentMethod, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  MPESA: 'M-Pesa',
  CARD: 'Card',
  CHEQUE: 'Cheque',
  OTHER: 'Other',
};

@Injectable({
  providedIn: 'root',
})
export class ReceiptService {
  private readonly http = inject(HttpClient);
  private readonly snackbarService = inject(SnackbarService);

  private readonly receipts = signal<Receipt[]>([]);
  private readonly pagination = signal<ReceiptListResponse['pagination'] | null>(null);
  private readonly receiptsLoading = signal(false);

  readonly getReceipts = this.receipts.asReadonly();
  readonly getPagination = this.pagination.asReadonly();
  readonly getReceiptsLoading = this.receiptsLoading.asReadonly();

  clearReceipts(): void {
    this.receipts.set([]);
    this.pagination.set(null);
    this.receiptsLoading.set(false);
  }

  getReceiptList(params: ReceiptQueryParams): Observable<ReceiptListResponse> {
    let httpParams = new HttpParams();

    if (params.fromDate) httpParams = httpParams.set('fromDate', params.fromDate);
    if (params.toDate) httpParams = httpParams.set('toDate', params.toDate);
    if (params.search) httpParams = httpParams.set('search', params.search);
    if (params.invoiceId) httpParams = httpParams.set('invoiceId', params.invoiceId);
    if (params.page != null) httpParams = httpParams.set('page', params.page);
    if (params.limit != null) httpParams = httpParams.set('limit', params.limit);

    return this.http.get<ReceiptListResponse>(
      `${environment.apiUrl}/receipts`,
      { params: httpParams },
    ).pipe(
      shareReplay(1),
    );
  }

  getReceiptPage(params: ReceiptQueryParams): Observable<{ receipts: Receipt[]; pagination: ReceiptListResponse['pagination'] }> {
    return this.getReceiptList(params).pipe(
      map((response) => ({
        receipts: response.data.map((item) => this.mapApiReceipt(item)),
        pagination: response.pagination,
      })),
    );
  }

  bulkSendReceipts(documentIds: string[], channels: ReceiptDeliveryChannel[]): Observable<BulkSendReceiptsResponse> {
    return this.http.post<BulkSendReceiptsResponse>(
      `${environment.apiUrl}/documents/receipts/bulk-send`,
      { documentIds, channels },
    );
  }

  resendReceiptPdf({ id, email, phone }: Pick<Receipt, 'id' | 'email' | 'phone'>): Observable<unknown> {
    const subject = 'Your monthly invoice/receipt';
    const message = 'Please find your invoice/receipt attached.';

    const requests: Observable<unknown>[] = [];
    if (email) {
      requests.push(
        this.http.post(`${environment.apiUrl}/documents/receipts/${id}/pdf/email`, {
          to: email,
          subject,
          message,
        }),
      );
    }
    if (phone) {
      requests.push(
        this.http.post(`${environment.apiUrl}/documents/receipts/${id}/pdf/sms`, {
          to: phone,
          subject,
          message,
        }),
      );
    }

    if (requests.length === 0) {
      return of(undefined);
    }

    return forkJoin(requests);
  }

  downloadReceiptPdf({ id, receiptNumber }: Pick<Receipt, 'id' | 'receiptNumber'>): void {
    this.http
      .get(`${environment.apiUrl}/documents/receipts/${id}/pdf`, {
        responseType: 'blob',
      })
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `${receiptNumber.replace(/^#/, '')}.pdf`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 0);
        },
        error: (error) => {
          console.error('Failed to download receipt PDF', error);
          this.snackbarService.error(getErrorMessage(error, 'Could not download the receipt PDF. Please try again.', 'You do not have permission to download receipts.'));
        },
      });
  }

  loadReceipts(params: ReceiptQueryParams): void {
    this.receiptsLoading.set(true);
    this.getReceiptList(params).subscribe({
      next: (response) => {
        this.receipts.set(response.data.map((item) => this.mapApiReceipt(item)));
        this.pagination.set(response.pagination);
        this.receiptsLoading.set(false);
      },
      error: (error) => {
        console.error('Failed to load receipts', error);
        this.receipts.set([]);
        this.pagination.set(null);
        this.receiptsLoading.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load receipts. Please try again.', 'You do not have permission to view receipts.'));
      },
    });
  }

  private mapApiReceipt(item: ReceiptApiItem): Receipt {
    const amount = Number(item.amount ?? item.payment.amount) || 0;
    const allocatedTotal = item.allocations.reduce(
      (sum, allocation) => sum + (Number(allocation.amount) || 0),
      0,
    );
    const outstandingBalance = Math.max(0, amount - allocatedTotal);
    const tenantName = [item.tenant?.firstName, item.tenant?.lastName]
      .filter(Boolean)
      .join(' ') || 'Unknown Tenant';

    return {
      id: item.id,
      receiptNumber: `#${item.receiptNumber}`,
      tenant: tenantName,
      initials: tenantName
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || '—',
      unit: item.propertyUnit?.unitNumber || item.tenancy?.propertyUnit || '—',
      property: item.property?.name || '—',
      channel: PAYMENT_METHOD_LABELS[item.payment.paymentMethod] ?? item.payment.paymentMethod,
      transactionReference: item.payment.referenceNumber || item.payment.id,
      timestamp: item.issuedAt,
      amount,
      allocationStatus: outstandingBalance > 0 ? 'partial' : 'allocated',
      outstandingBalance,
      invoiceNumber: `#${item.invoice?.invoiceNumber ?? ''}`,
      allocations: item.allocations.map((allocation) => this.mapAllocation(allocation)),
      unallocatedBalance: outstandingBalance,
      email: item.tenant?.email || '',
      phone: item.tenant?.phone || '',
      emailSent: Boolean(item.emailSend),
      smsSent: Boolean(item.smsSent),
    };
  }

  private mapAllocation(allocation: ReceiptAllocationApiItem): Receipt['allocations'][number] {
    const kind = allocation.kind?.toUpperCase();
    const description =
      kind === 'PREPAYMENT'
        ? 'Prepayment'
        : kind === 'CARRY_FORWARD'
          ? 'Balance carry-forward'
          : 'Invoice allocation';

    return {
      description,
      amount: Number(allocation.amount) || 0,
    };
  }
}
