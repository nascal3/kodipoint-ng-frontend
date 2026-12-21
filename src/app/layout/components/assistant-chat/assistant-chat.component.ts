import { MatTooltipModule } from '@angular/material/tooltip';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import {
  AssistantChatService,
  ChatHistoryMessage,
} from './assistant-chat.service';

interface ChatMessage {
  role: 'assistant' | 'user';
  text: string;
  html?: SafeHtml;
}

@Component({
  selector: 'app-assistant-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatTooltipModule],
  templateUrl: './assistant-chat.component.html',
  styleUrl: './assistant-chat.component.scss',
})
export class AssistantChatComponent {
  private readonly messageList = viewChild<ElementRef<HTMLDivElement>>('messageList');
  private readonly launcher = viewChild<ElementRef<HTMLButtonElement>>('chatLauncher');
  private readonly chatService = inject(AssistantChatService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly history: ChatHistoryMessage[] = [];

  readonly isOpen = signal(false);
  readonly isLoading = signal(false);
  readonly draft = signal('');
  readonly messages = signal<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Hi! I can help you review tenant balances, rent collected, and property occupancy. What would you like to know?',
      html: this.renderMarkdown(
        'Hi! I can help you review tenant balances, rent collected, and property occupancy. What would you like to know?',
      ),
    },
  ]);

  readonly suggestions = ['Occupancy rate', 'Rent summary'];

  constructor() {
    afterRenderEffect(() => {
      this.messages();
      this.isLoading();

      const container = this.messageList()?.nativeElement;
      container?.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    });
  }

  toggle(): void {
    const opening = !this.isOpen();
    this.isOpen.set(opening);

    if (!opening) {
      const activeElement = document.activeElement;
      if (activeElement instanceof HTMLElement && activeElement.closest('.chat-panel')) {
        this.launcher()?.nativeElement.focus();
      }
    }
  }

  setDraft(value: string): void {
    this.draft.set(value);
  }

  async sendMessage(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text || this.isLoading()) return;

    this.messages.update((messages) => [...messages, { role: 'user', text }]);
    this.draft.set('');
    this.isLoading.set(true);

    this.history.push({ role: 'user', content: text });

    try {
      const response = await this.chatService.send(text, [...this.history]);

      this.history.push({ role: 'assistant', content: response.message });
      this.messages.update((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: response.message,
          html: this.renderMarkdown(response.message),
        },
      ]);

      if (response.type === 'redirect') {
        const navigated = await this.router.navigateByUrl(response.url);
        if (!navigated) {
          const errorText =
            'I tried to open that page, but the link was invalid.';
          this.messages.update((messages) => [
            ...messages,
            {
              role: 'assistant',
              text: errorText,
              html: this.renderMarkdown(errorText),
            },
          ]);
        }
      }
    } catch {
      const errorText =
        'Sorry, I could not reach the assistant service. Please try again.';
      this.messages.update((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: errorText,
          html: this.renderMarkdown(errorText),
        },
      ]);
    } finally {
      this.isLoading.set(false);
    }
  }

  private renderMarkdown(text: string): SafeHtml {
    const html = DOMPurify.sanitize(
      marked.parse(text, { async: false, breaks: true, gfm: true }) as string,
    );
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }
}
