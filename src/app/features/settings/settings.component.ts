import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { AgencySettingsComponent } from './components/agency-settings/agency-settings.component';
import { NotificationSettingsComponent } from './components/notification-settings/notification-settings.component';
import { MembersPermissionsSettingsComponent } from './components/members-permissions-settings/members-permissions-settings.component';
import { ProfileSettingsComponent } from './components/profile-settings/profile-settings.component';

type SettingsTab = 'profile' | 'agency' | 'members' | 'notifications';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    MatTabsModule,
    ProfileSettingsComponent,
    AgencySettingsComponent,
    NotificationSettingsComponent,
    MembersPermissionsSettingsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.component.html',
  styleUrl: './settings.component.scss',
})
export class SettingsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly tabs: readonly SettingsTab[] = [
    'profile',
    'agency',
    'members',
    'notifications',
  ];

  private readonly tabParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('tab'))),
  );

  readonly selectedIndex = computed(() => {
    const index = this.tabs.indexOf(this.tabParam() as SettingsTab);
    return index === -1 ? 0 : index;
  });

  onTabChange(index: number): void {
    const tab = this.tabs[index];
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'profile' ? null : tab },
      queryParamsHandling: 'merge',
    });
  }
}
