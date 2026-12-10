import { CdkTrapFocus } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { formatDate, CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import type { InvoiceDetails } from '../models/invoice.model';
import { InvoiceService } from '../services/invoice.service';

@Component({
  selector: 'app-cancel-adjust-invoice-modal',
  standalone: true,
  imports: [CommonModule, CdkTrapFocus, FormsModule, ReactiveFormsModule, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cancel-adjust-invoice-modal.component.html',
  styleUrl: './cancel-adjust-invoice-modal.component.scss',
})
export class CancelAdjustInvoiceModalComponent implements OnInit {
  private readonly invoiceService = inject(InvoiceService);
  private readonly snackbarService = inject(SnackbarService);

  readonly invoice = input.required<InvoiceDetails>();
  readonly closed = output<void>();
  readonly invoiceChanged = output<void>();
  readonly dueDateControl = new FormControl<Date | null>(null, Validators.required);
  readonly notesControl = new FormControl('', { nonNullable: true });
  readonly issueDateMin = signal<Date | null>(null);
  readonly isSubmitting = signal(false);
  readonly isCancelConfirmOpen = signal(false);
  readonly errorMessage = signal('');

  ngOnInit(): void {
    this.issueDateMin.set(this.parseISODate(this.invoice().issueDateISO));
    this.dueDateControl.setValue(this.parseISODate(this.invoice().dueDateISO));
    this.notesControl.setValue(this.invoice().notes ?? '');
  }

  close(): void {
    if (!this.isSubmitting()) this.closed.emit();
  }

  saveChanges(): void {
    this.dueDateControl.markAsTouched();
    const dueDate = this.dueDateControl.value;
    if (this.dueDateControl.invalid || !dueDate || this.isSubmitting()) return;

    this.errorMessage.set('');
    this.isSubmitting.set(true);
    this.invoiceService.updateInvoice(this.invoice().id, {
      dueDate: formatDate(dueDate, 'yyyy-MM-dd', 'en-US'),
      notes: this.notesControl.value,
    }).pipe(
      finalize(() => this.isSubmitting.set(false)),
    ).subscribe({
      next: () => {
        this.snackbarService.success('Invoice details updated.');
        this.invoiceChanged.emit();
        this.closed.emit();
      },
      error: (error: unknown) => {
        console.error('Failed to update invoice', error);
        const message = this.getErrorMessage(error, 'Could not update the invoice. Please try again.');
        this.errorMessage.set(message);
        this.snackbarService.error(message);
      },
    });
  }

  openCancelConfirm(): void {
    if (!this.isSubmitting()) this.isCancelConfirmOpen.set(true);
  }

  dismissCancelConfirm(): void {
    if (!this.isSubmitting()) this.isCancelConfirmOpen.set(false);
  }

  confirmCancelInvoice(): void {
    this.isCancelConfirmOpen.set(false);
    this.cancelInvoice();
  }

  cancelInvoice(): void {
    if (this.isSubmitting() || this.isCancelConfirmOpen()) return;

    this.errorMessage.set('');
    this.isSubmitting.set(true);
    this.invoiceService.cancelInvoice(this.invoice().id).pipe(
      finalize(() => this.isSubmitting.set(false)),
    ).subscribe({
      next: () => {
        this.snackbarService.success('Invoice cancelled.');
        this.invoiceChanged.emit();
        this.closed.emit();
      },
      error: (error: unknown) => {
        console.error('Failed to cancel invoice', error);
        const message = this.getErrorMessage(error, 'Could not cancel the invoice. Please try again.');
        this.errorMessage.set(message);
        this.snackbarService.error(message);
      },
    });
  }

  formatAmount(amount: number): string {
    return new Intl.NumberFormat('en-KE', {
      maximumFractionDigits: 0,
      useGrouping: true,
    }).format(Number(amount));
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
        return 'status-pending';
    }
  }

  getStatusLabel(status: string): string {
    return status.toUpperCase().replace(/_/g, ' ');
  }

  private parseISODate(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return null;

    const [, year, month, day] = match;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse && typeof error.error?.message === 'string') {
      return error.error.message;
    }
    return fallback;
  }
}
