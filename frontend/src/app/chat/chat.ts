import { Component, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import {
  ChatMessage,
  HistoryTurn,
  MAX_HISTORY_CONTENT,
  MAX_HISTORY_TURNS,
  MAX_QUESTION_LENGTH,
  ShownSource,
  Source,
} from './chat.models';
import { ChatService, toUserMessage } from './chat.service';

const WELCOME_ID = 0;

const SUGGESTIONS = [
  'Veri Yapıları dersini kim veriyor?',
  '5. yarıyıl teknik seçmeli dersler neler?',
  'Staj kaç iş günü?',
  'Bütünleme sınavına kimler girebilir?',
];

// Cevapta [n] atıfları varsa sadece atıf yapılan kaynaklar numarasıyla gösterilir; yoksa hepsi gösterilir
function shownSources(answer: string, sources: Source[]): ShownSource[] {
  const cited = new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const numbered = sources.map((s, i) => ({ ...s, n: i + 1 }));
  const kept = numbered.filter((s) => cited.has(s.n));
  const list: ShownSource[] = kept.length > 0 ? kept : sources.map((s) => ({ ...s, n: undefined }));
  const seen = new Set<string>();
  return list.filter((s) => {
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
  protected readonly suggestions = SUGGESTIONS;

  protected readonly messages = signal<ChatMessage[]>([
    {
      id: WELCOME_ID,
      role: 'assistant',
      text: 'Merhaba! Ders planı ve ders içerikleri, bu dönemin ders programı ve dersi veren hocalar, sınav kuralları, staj, yatay geçiş, burs ve yurt gibi konularda bölümün ve üniversitenin resmî belgelerine dayanarak cevap verebilirim.',
    },
  ]);
  protected readonly draft = signal('');
  protected readonly loading = signal(false);
  protected readonly logoVisible = signal(true);
  protected readonly hasUserMessage = computed(() => this.messages().some((m) => m.role === 'user'));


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

  protected sourceLabel(url: string): string {
    const u = new URL(url);
    return u.hostname + u.pathname;
  }

  protected askSuggestion(question: string): void {
    this.draft.set(question);
    this.send();
  }

  protected send(): void {
    if (!this.canSend()) return;

    const question = this.draft().trim();
    const history = this.buildHistory();
    this.addMessage({ role: 'user', text: question });
    this.draft.set('');
    this.loading.set(true);

    this.chatService.ask(question, history).subscribe({
      next: (res) => {
        this.addMessage({
          role: 'assistant',
          text: res.answer,
          sources: res.notFound ? [] : shownSources(res.answer, res.sources),
          searchedQuestion: res.rewrittenQuestion,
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

  private buildHistory(): HistoryTurn[] {
    return this.messages()
      .filter((m) => m.id !== WELCOME_ID && !m.isError)
      .slice(-MAX_HISTORY_TURNS)
      .map((m) => ({ role: m.role, content: m.text.slice(0, MAX_HISTORY_CONTENT) }));
  }

  private addMessage(message: Omit<ChatMessage, 'id'>): void {
    this.messages.update((list) => [...list, { ...message, id: this.nextId++ }]);
  }
}