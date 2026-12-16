import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CommonModule, formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin, finalize } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { ReceiptService } from '@app/features/receipts/services/receipt.service';
import type { CreatePaymentReceipt, InvoiceDetails, PaymentMethod } from '../models/invoice.model';
import { InvoiceService } from '../services/invoice.service';

@Component({
  selector: 'app-record-payment-modal',
  standalone: true,
  imports: [CommonModule, CdkTrapFocus, FormsModule, ReactiveFormsModule, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './record-payment-modal.component.html',
  styleUrl: './record-payment-modal.component.scss',
})
export class RecordPaymentModalComponent implements OnInit {
  private readonly invoiceService = inject(InvoiceService);
  private readonly receiptService = inject(ReceiptService);
  private readonly snackbarService = inject(SnackbarService);

  readonly invoice = input.required<InvoiceDetails>();
  readonly closed = output<void>();
  readonly paymentRecorded = output<void>();
  readonly amountControl = new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]);
  readonly paymentDateControl = new FormControl<Date | null>(new Date(), Validators.required);
  readonly paymentMethodControl = new FormControl<PaymentMethod>('MPESA', { nonNullable: true });
  readonly notesControl = new FormControl('', { nonNullable: true });
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');

  ngOnInit(): void {
    this.amountControl.setValue(this.invoice().totalPayable);
  }

  close(): void {
    if (!this.isSubmitting()) this.closed.emit();
  }

  submitPayment(): void {
    this.amountControl.markAsTouched();
    this.paymentDateControl.markAsTouched();
    const amount = this.amountControl.value;
    const paymentDate = this.paymentDateControl.value;

    if (
      this.amountControl.invalid ||
      this.paymentDateControl.invalid ||
      amount === null ||
      !paymentDate ||
      this.isSubmitting()
    ) {
      return;
    }

    this.errorMessage.set('');
    this.isSubmitting.set(true);
    this.invoiceService.createPayment({
      invoiceId: this.invoice().id,
      amount,
      paymentDate: formatDate(paymentDate, 'yyyy-MM-dd', 'en-US'),
      paymentMethod: this.paymentMethodControl.value,
      notes: this.notesControl.value.trim(),
    }).pipe(
      finalize(() => this.isSubmitting.set(false)),
    ).subscribe({
      next: (response) => {
        this.snackbarService.success('Payment receipt recorded.');
        this.sendReceiptCopies(response.receipts ?? []);
        this.paymentRecorded.emit();
      },
      error: (error: unknown) => {
        console.error('Failed to record payment', error);
        const message = getErrorMessage(error, 'Could not record the payment. Please try again.', 'You do not have permission to record payments.');
        this.errorMessage.set(message);
        this.snackbarService.error(message);
      },
    });
  }

  private sendReceiptCopies(receipts: CreatePaymentReceipt[]): void {
    if (!receipts.length) return;

    const trace = this.invoice().deliveryVerificationTrace;
    const email = trace?.email || this.invoice().delivery.email || '';
    const phone = trace?.phone || this.invoice().delivery.sms || '';

    if (!email && !phone) {
      this.snackbarService.error('Receipt created, but the tenant has no email or phone on file to send it to.');
      return;
    }

    forkJoin(
      receipts.map((receipt) =>
        this.receiptService.resendReceiptPdf({ id: receipt.id, email, phone }),
      ),
    ).subscribe({
      next: () => this.snackbarService.success('Receipt sent to the tenant by email and SMS.'),
      error: (error: unknown) => {
        console.error('Failed to send receipt copies', error);
        this.snackbarService.error(getErrorMessage(error, 'Receipt was recorded, but sending it by email/SMS failed.', 'You do not have permission to send receipts.'));
      },
    });
  }

  formatAmount(amount: number): string {
    return new Intl.NumberFormat('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      useGrouping: true,
    }).format(amount);
  }
}
