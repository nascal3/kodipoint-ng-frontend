import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { TenantItem } from '../models/tenants.interface';
import { TenantsService } from '../services/tenants.service';

type DeliveryChannel = 'EMAIL' | 'SMS' | 'BOTH';

@Component({
  selector: 'app-bulk-send-tenant-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, CdkTrapFocus, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bulk-send-tenant-modal.component.html',
  styleUrl: './bulk-send-tenant-modal.component.scss',
})
export class BulkSendTenantModalComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly tenantsService = inject(TenantsService);
  private readonly snackbarService = inject(SnackbarService);

  readonly tenants = input<TenantItem[]>([]);
  readonly closed = output<void>();
  readonly sent = output<void>();

  readonly deliveryChannel = signal<DeliveryChannel>('BOTH');
  readonly searchQuery = signal('');
  readonly selectedIds = signal<Set<string>>(new Set());
  readonly subject = signal('');
  readonly message = signal('');
  readonly isSending = signal(false);

  readonly filteredTenants = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return this.tenants();
    return this.tenants().filter((tenant) =>
      `${tenant.name} ${tenant.phone} ${tenant.email} ${tenant.premises} ${tenant.unit}`
        .toLowerCase()
        .includes(query),
    );
  });

  readonly selectedTenants = computed(() =>
    this.tenants().filter((tenant) => this.selectedIds().has(tenant.id)),
  );

  readonly allFilteredSelected = computed(() =>
    this.filteredTenants().length > 0 &&
    this.filteredTenants().every((tenant) => this.selectedIds().has(tenant.id)),
  );

  readonly hasInvalidRecipients = computed(() =>
    this.selectedTenants().some((tenant) =>
      (this.deliveryChannel() !== 'SMS' && !tenant.email) ||
      (this.deliveryChannel() !== 'EMAIL' && !tenant.phone),
    ),
  );

  readonly canSend = computed(() =>
    this.selectedTenants().length > 0 &&
    this.message().trim().length > 0 &&
    (this.deliveryChannel() === 'SMS' || this.subject().trim().length > 0) &&
    !this.hasInvalidRecipients() &&
    !this.isSending(),
  );

  setDeliveryChannel(channel: DeliveryChannel): void {
    this.deliveryChannel.set(channel);
  }

  isSelected(tenantId: string): boolean {
    return this.selectedIds().has(tenantId);
  }

  toggleTenant(tenant: TenantItem): void {
    this.selectedIds.update((selected) => {
      const next = new Set(selected);
      if (next.has(tenant.id)) next.delete(tenant.id);
      else next.add(tenant.id);
      return next;
    });
  }

  toggleAllFiltered(): void {
    this.selectedIds.update((selected) => {
      const next = new Set(selected);
      if (this.allFilteredSelected()) {
        this.filteredTenants().forEach((tenant) => next.delete(tenant.id));
      } else {
        this.filteredTenants().forEach((tenant) => next.add(tenant.id));
      }
      return next;
    });
  }

  onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.searchQuery.set(event.target.value);
    }
  }

  getInitials(tenant: TenantItem): string {
    return tenant.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  close(): void {
    if (!this.isSending()) this.closed.emit();
  }

  sendBroadcast(): void {
    const recipients = this.selectedTenants();
    if (!this.canSend()) return;

    this.isSending.set(true);
    const sendSms = this.deliveryChannel() !== 'EMAIL';
    const sendEmail = this.deliveryChannel() !== 'SMS';
    const requests = recipients.map((tenant) =>
      this.tenantsService.sendTenantMessage({
        email: tenant.email,
        phone: tenant.phone,
        sendSms,
        sendEmail,
        subject: this.subject().trim(),
        message: this.message().trim(),
      }),
    );

    forkJoin(requests)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isSending.set(false)))
      .subscribe({
        next: () => {
          this.snackbarService.success(`Message sent to ${recipients.length} tenant${recipients.length === 1 ? '' : 's'}.`);
          this.sent.emit();
        },
        error: () => {
          this.snackbarService.error('Could not send the broadcast. Please try again.');
        },
      });
  }
}
