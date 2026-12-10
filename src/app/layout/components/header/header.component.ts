import { ChangeDetectionStrategy, Component, inject, input, OnInit, output } from '@angular/core';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { UserService } from '@app/core/services/user.service';
import { SettingsService } from '@app/features/settings/services/settings.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [MATERIAL_MODULES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly settingsService = inject(SettingsService);

  readonly pageTitle = input<string | undefined>(undefined);
  readonly userName = this.userService.userName;
  readonly userEmail = this.userService.userEmail;
  readonly userInitials = this.userService.userInitials;
  readonly profileSelected = output<void>();
  readonly settingsSelected = output<void>();
  readonly logout = output<void>();
  readonly showNotificationCount = this.settingsService.showNotificationCount;

  ngOnInit(): void {
    this.settingsService.loadUserProfile().subscribe({
      error: (error: unknown) => {
        console.error('Failed to load user profile for notification count:', error);
      },
    });
  }
}
