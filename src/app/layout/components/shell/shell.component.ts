import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { HeaderComponent } from '../header/header.component';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { AuthTokenService } from '@app/core/services/auth-token.service';
import { UserService } from '@app/core/services/user.service';
import { InvoiceService } from '@app/features/invoice/services/invoice.service';
import { AssistantChatComponent } from '../assistant-chat/assistant-chat.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, SidebarComponent, AssistantChatComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  private readonly userService = inject(UserService);
  private readonly router = inject(Router);
  private readonly authTokenService = inject(AuthTokenService);
  private readonly invoiceService = inject(InvoiceService);

  readonly pageTitle = signal('');
  sidebarCollapsed = signal(false);

  constructor() {
    this.updatePageTitle();
    this.router.events.subscribe(() => {
      this.updatePageTitle();
    });
  }

  private updatePageTitle(): void {
    const url = this.router.url;
    const routeTitleMap: Record<string, string> = {
      '/properties': 'Properties',
      '/dashboard': 'Dashboard',
      '/tenants': 'Tenants',
      '/invoice': 'Invoice',
      '/receipts': 'Receipts & Payments',
      '/settings': 'Settings',
    };

    const title = Object.entries(routeTitleMap).find(([route]) => url.includes(route))?.[1] || '';
    this.pageTitle.set(title);
  }

  logout(): void {
    this.authTokenService.removeToken();
    this.userService.clearUser();
    this.invoiceService.clearInvoices();
    this.router.navigate(['/login']);
  }

  navigateToSettings(): void {
    this.router.navigate(['/settings']);
  }
}
