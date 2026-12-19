import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthTokenService } from '../../../core/services/auth-token.service';

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ChatResponse =
  | { type: 'text'; message: string }
  | { type: 'redirect'; url: string; message: string };

@Injectable({
  providedIn: 'root',
})
export class AssistantChatService {
  private readonly http = inject(HttpClient);
  private readonly authTokenService = inject(AuthTokenService);

  private readonly chatUrl = environment.assistantChatUrl;

  send(
    message: string,
    history: ChatHistoryMessage[] = [],
  ): Promise<ChatResponse> {
    return firstValueFrom(
      this.http.post<ChatResponse>(this.chatUrl, {
        message,
        history,
        accessToken: this.authTokenService.getToken() ?? undefined,
      }),
    );
  }
}
