import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { AuthService } from '@app/core/services/auth.service';
import { map } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-auth-error',
  standalone: true,
  imports: [
    MATERIAL_MODULES,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-error.component.html',
  styleUrl: './auth-error.component.scss',
})
export class AuthErrorComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);

  readonly errorMessage = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => params.get('message')?.trim() || 'Sign-in is temporarily unavailable. Please try again shortly.'),
    ),
    { initialValue: 'Sign-in is temporarily unavailable. Please try again shortly.' },
  );

  retryGoogle(): void {
    this.authService.googleLogin();
  }
}
