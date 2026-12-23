import { Component, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { Sidebar } from '../sidebar/sidebar';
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
import { ConversationStore } from './conversation.store';

const WELCOME =
  'Merhaba! Ders planı ve ders içerikleri, bu dönemin ders programı ve dersi veren hocalar, sınav kuralları, staj, yatay geçiş, burs ve yurt gibi konularda bölümün ve üniversitenin resmî belgelerine dayanarak cevap verebilirim.';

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
  imports: [Sidebar],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat {
  private readonly chatService = inject(ChatService);
  protected readonly store = inject(ConversationStore);

  protected readonly maxLength = MAX_QUESTION_LENGTH;
  protected readonly suggestions = SUGGESTIONS;
  protected readonly welcome = WELCOME;

  protected readonly messages = computed<ChatMessage[]>(() => this.store.active()?.messages ?? []);
  protected readonly draft = signal('');
  // Cevap beklenen sohbet: kullanıcı başka sohbete geçse de cevap doğru sohbete yazılır
  private readonly pendingId = signal<string | undefined>(undefined);
  private readonly waiting = signal(false);
  protected readonly loading = computed(() => this.waiting() && this.pendingId() === this.store.activeId());
  protected readonly busy = computed(() => this.waiting());
  protected readonly logoVisible = signal(true);

  protected readonly canSend = computed(() => {
    const text = this.draft().trim();
    return text.length > 0 && text.length <= this.maxLength && !this.waiting();
  });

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
    const conversationId = this.store.addMessage(this.store.activeId(), { role: 'user', text: question });
    this.draft.set('');
    this.pendingId.set(conversationId);
    this.waiting.set(true);

    this.chatService.ask(question, history).subscribe({
      next: (res) => {
        this.store.addMessage(conversationId, {
          role: 'assistant',
          text: res.answer,
          sources: res.notFound ? [] : shownSources(res.answer, res.sources),
          searchedQuestion: res.rewrittenQuestion,
        });
        this.waiting.set(false);
      },
      error: (err: unknown) => {
        console.error('Chat isteği başarısız:', err);
        this.store.addMessage(conversationId, { role: 'assistant', text: toUserMessage(err), isError: true });
        this.waiting.set(false);
      },
    });
  }

  private buildHistory(): HistoryTurn[] {
    return this.messages()
      .filter((m) => !m.isError)
      .slice(-MAX_HISTORY_TURNS)
      .map((m) => ({ role: m.role, content: m.text.slice(0, MAX_HISTORY_CONTENT) }));
  }
}