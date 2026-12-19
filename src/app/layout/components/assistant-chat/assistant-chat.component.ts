import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  signal,
  viewChild,
} from '@angular/core';

interface ChatMessage {
  role: 'assistant' | 'user';
  text: string;
}

@Component({
  selector: 'app-assistant-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assistant-chat.component.html',
  styleUrl: './assistant-chat.component.scss',
})
export class AssistantChatComponent {
  private readonly messageList = viewChild<ElementRef<HTMLDivElement>>('messageList');

  readonly isOpen = signal(false);
  readonly isLoading = signal(false);
  readonly draft = signal('');
  readonly messages = signal<ChatMessage[]>([
    { role: 'user', text: 'Which tenants have partial payments or balances right now?' },
    {
      role: 'assistant',
      text: 'I can help you review tenant balances, rent collected, and property occupancy.',
    },
    { role: 'user', text: 'Summarize total rent collected vs owed' },
    {
      role: 'assistant',
      text: 'Review rent collected, outstanding balances, and payment activity across your portfolio.',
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
    this.isOpen.update((open) => !open);
  }

  setDraft(value: string): void {
    this.draft.set(value);
  }

  sendMessage(event: SubmitEvent): void {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text || this.isLoading()) return;

    this.messages.update((messages) => [...messages, { role: 'user', text }]);
    this.draft.set('');
    this.isLoading.set(true);

    window.setTimeout(() => {
      this.messages.update((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: 'The assistant service is not connected yet. Your message is ready to be sent once it is configured.',
        },
      ]);
      this.isLoading.set(false);
    }, 1400);
  }
}
