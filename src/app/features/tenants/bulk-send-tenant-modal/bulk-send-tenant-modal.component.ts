import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, finalize, map, of } from 'rxjs';
import { InfiniteScrollDirective } from 'ngx-infinite-scroll';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';
import { Tenant, TenantItem } from '../models/tenants.interface';
import { TenantsService } from '../services/tenants.service';

type DeliveryChannel = 'EMAIL' | 'SMS' | 'BOTH';
type TenantListItem = Pick<TenantItem, 'id' | 'name' | 'phone' | 'email' | 'premises' | 'unit'>;

@Component({
  selector: 'app-bulk-send-tenant-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, CdkTrapFocus, InfiniteScrollDirective, ...MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bulk-send-tenant-modal.component.html',
  styleUrl: './bulk-send-tenant-modal.component.scss',
})
export class BulkSendTenantModalComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly tenantsService = inject(TenantsService);
  private readonly snackbarService = inject(SnackbarService);
  private readonly searchChanges = new Subject<string>();

  readonly status = input<string>('All');
  readonly closed = output<void>();
  readonly sent = output<void>();

  readonly deliveryChannel = signal<DeliveryChannel>('BOTH');
  readonly searchQuery = signal('');
  readonly tenantItems = signal<TenantListItem[]>([]);
  readonly selectedTenants = signal<TenantListItem[]>([]);
  readonly subject = signal('');
  readonly message = signal('');
  readonly isSending = signal(false);
  readonly isLoadingTenants = signal(false);
  readonly hasMoreTenants = signal(false);
  private page = 1;

  readonly allFilteredSelected = computed(() =>
    this.tenantItems().length > 0 &&
    this.tenantItems().every((tenant) => this.isSelected(tenant.id)),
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

  ngOnInit(): void {
    this.searchChanges
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadTenants());
    this.loadTenants();
  }

  setDeliveryChannel(channel: DeliveryChannel): void {
    this.deliveryChannel.set(channel);
  }

  isSelected(tenantId: string): boolean {
    return this.selectedTenants().some((tenant) => tenant.id === tenantId);
  }

  toggleTenant(tenant: TenantListItem): void {
    this.selectedTenants.update((selected) =>
      selected.some((item) => item.id === tenant.id)
        ? selected.filter((item) => item.id !== tenant.id)
        : [...selected, tenant],
    );
  }

  toggleAllFiltered(): void {
    this.selectedTenants.update((selected) => {
      if (this.allFilteredSelected()) {
        const filteredIds = new Set(this.tenantItems().map((tenant) => tenant.id));
        return selected.filter((tenant) => !filteredIds.has(tenant.id));
      }
      const selectedIds = new Set(selected.map((tenant) => tenant.id));
      return [...selected, ...this.tenantItems().filter((tenant) => !selectedIds.has(tenant.id))];
    });
  }

  onSearchInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.searchQuery.set(event.target.value);
      this.searchChanges.next(event.target.value);
    }
  }

  onScrolled(): void {
    if (!this.isLoadingTenants() && this.hasMoreTenants()) {
      this.loadTenants(true);
    }
  }

  private loadTenants(append = false): void {
    const nextPage = append ? this.page + 1 : 1;
    this.isLoadingTenants.set(true);
    const status = this.status() === 'All' ? undefined : this.status();
    const name = this.searchQuery().trim() || undefined;

    this.tenantsService
      .getTenants(nextPage, 20, { status, name })
      .pipe(
        map((response) => ({
          items: response.data.map((tenant) => this.mapSearchResult(tenant)),
          page: response.pagination.page,
          hasNextPage: response.pagination.hasNextPage,
        })),
        catchError((error: unknown) => {
          this.snackbarService.error(getErrorMessage(error, 'Could not load tenants. Please try again.', 'You do not have permission to view tenants.'));
          return of({ items: [] as TenantListItem[], page: nextPage, hasNextPage: false });
        }),
        finalize(() => this.isLoadingTenants.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ items, page, hasNextPage }) => {
        this.tenantItems.update((current) => (append ? [...current, ...items] : items));
        this.page = page;
        this.hasMoreTenants.set(hasNextPage);
      });
  }

  private mapSearchResult(tenant: Tenant): TenantListItem {
    const activeTenancy = tenant.tenancies?.[0];
    return {
      id: tenant.id,
      name: `${tenant.firstName} ${tenant.lastName}`.trim(),
      phone: tenant.phone,
      email: tenant.email,
      premises: activeTenancy?.property?.name || 'N/A',
      unit: activeTenancy?.unit?.unitNumber || 'N/A',
    };
  }

  getInitials(tenant: TenantListItem): string {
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

    this.tenantsService
      .sendTenantBulkMessage({
        recipients: recipients.map((tenant) => ({ email: tenant.email, phone: tenant.phone })),
        sendSms,
        sendEmail,
        subject: this.subject().trim(),
        message: this.message().trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.isSending.set(false)))
      .subscribe({
        next: (response) => {
          response.results.forEach((result) => {
            if (sendEmail && !result.emailQueued) {
              console.warn(`Tenant message to ${result.emailTo ?? result.recipient.email ?? result.index}: EMAIL was not queued`);
            }
            if (sendSms && !result.smsQueued) {
              console.warn(`Tenant message to ${result.smsTo ?? result.recipient.phone ?? result.index}: SMS was not queued`);
            }
          });
          response.errors.forEach((error) =>
            console.warn(
              `Tenant message to ${error.recipient.email ?? error.recipient.phone ?? `recipient ${error.index}`} failed: ${error.error}`,
            ),
          );

          if (response.failed > 0) {
            this.snackbarService.warning(
              `${response.successful} of ${response.total} messages sent; ${response.failed} failed.`,
            );
          } else {
            this.snackbarService.success(`Message sent to ${response.successful} tenant${response.successful === 1 ? '' : 's'}.`);
          }
          if (response.successful > 0) {
            this.sent.emit();
          }
        },
        error: (error: unknown) => {
          this.snackbarService.error(getErrorMessage(error, 'Could not send the broadcast. Please try again.', 'You do not have permission to send tenant messages.'));
        },
      });
  }
}
