import { Component, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { ChatMessage, MAX_QUESTION_LENGTH, Source } from './chat.models';
import { ChatService, toUserMessage } from './chat.service';

function uniqueSources(sources: Source[]): Source[] {
  const seen = new Set<string>();
  return sources.filter((s) => {
    const key = `${s.source}#${s.page ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

@Component({
  selector: 'app-chat',
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat {
  private readonly chatService = inject(ChatService);

  protected readonly maxLength = MAX_QUESTION_LENGTH;

  protected readonly messages = signal<ChatMessage[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Merhaba! Ders planı, devamsızlık, bütünleme, staj gibi konularda bölüm belgelerine dayanarak cevap verebilirim.',
    },
  ]);
  protected readonly draft = signal('');
  protected readonly loading = signal(false);

  protected readonly canSend = computed(() => {
    const text = this.draft().trim();
    return text.length > 0 && text.length <= this.maxLength && !this.loading();
  });

  private nextId = 1;
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    afterRenderEffect(() => {
      this.messages();
      this.loading();
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  protected onInput(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    this.send();
  }

  protected send(): void {
    if (!this.canSend()) return;

    const question = this.draft().trim();
    this.addMessage({ role: 'user', text: question });
    this.draft.set('');
    this.loading.set(true);

    this.chatService.ask(question).subscribe({
      next: (res) => {
        this.addMessage({
          role: 'assistant',
          text: res.answer,
          sources: uniqueSources(res.sources),
        });
        this.loading.set(false);
      },
      error: (err: unknown) => {
        console.error('Chat isteği başarısız:', err);
        this.addMessage({ role: 'assistant', text: toUserMessage(err), isError: true });
        this.loading.set(false);
      },
    });
  }

  private addMessage(message: Omit<ChatMessage, 'id'>): void {
    this.messages.update((list) => [...list, { ...message, id: this.nextId++ }]);
  }
}