import { Component, ElementRef, afterRenderEffect, computed, signal, viewChild } from '@angular/core';
import { ChatMessage, MAX_QUESTION_LENGTH } from './chat.models';
@Component({
  selector: 'app-chat',
  styleUrl: './chat.scss',
  templateUrl: './chat.html',
})
export class Chat {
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

  protected readonly canSend = computed(()=> {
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

    //Geçici
    setTimeout(() => {
      if (question.toLowerCase().includes('hata')) {
        this.addMessage({
          role: 'assistant',
          text: 'Sunucuya ulaşılamadı. Lütfen biraz sonra tekrar deneyin.',
          isError: true,
        });
      } else {
        this.addMessage({
          role: 'assistant',
          text: `(Sahte cevap) "${question}" sorusunu aldım.`,
          sources: [{ source: 'exam-regulations.pdf', page: 3, distance: 0.42 }],
        });
      }
      this.loading.set(false);
    }, 800);
  }

  private addMessage(message: Omit<ChatMessage, 'id'>): void {
    this.messages.update((list) => [...list, { ...message, id: this.nextId++ }]);
  }
}
