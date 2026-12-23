import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, signal, viewChild } from '@angular/core';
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

interface Category {
  icon: 'calendar' | 'people' | 'book' | 'campus';
  title: string;
  description: string;
  question: string;
}

// Karşılama kartları: her kart tıklanınca o konudaki örnek soruyu gönderir
const CATEGORIES: Category[] = [
  {
    icon: 'calendar',
    title: 'Ders Programı ve Derslikler',
    description: 'Ders saatleri, dersi veren hocalar, derslik ve kat bilgileri.',
    question: 'Veri Yapıları dersi nerede yapılıyor?',
  },
  {
    icon: 'people',
    title: 'Dersler ve Hocalar',
    description: 'Ders içerikleri, konuya göre dersler, hocaların alanları ve yayınları.',
    question: 'Yapay zekâ alanında çalışan hocalar kimler?',
  },
  {
    icon: 'book',
    title: 'Staj ve Yönetmelik',
    description: 'Staj kuralları, sınavlar, devamsızlık ve ders yükü.',
    question: 'Staj kaç iş günü?',
  },
  {
    icon: 'campus',
    title: 'Hazırlık ve Kampüs',
    description: 'Hazırlık sınıfı, akademik takvim, yurt, burs ve yemekhane.',
    question: 'Bilgisayar mühendisliğinde hazırlık var mı?',
  },
];

const HEALTH_INTERVAL_MS = 30_000;
const LAYOUT_KEY = 'ceng-asistan.kenar-cubugu';
const MIN_WIDTH = 200;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 270;
const MOBILE_QUERY = '(max-width: 768px)';

function loadLayout(): { open: boolean; width: number } {
  try {
    const data = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null') as { open?: unknown; width?: unknown } | null;
    const width = typeof data?.width === 'number' ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, data.width)) : DEFAULT_WIDTH;
    return { open: data?.open !== false, width };
  } catch {
    return { open: true, width: DEFAULT_WIDTH };
  }
}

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
  protected readonly categories = CATEGORIES;

  protected readonly messages = computed<ChatMessage[]>(() => this.store.active()?.messages ?? []);
  protected readonly draft = signal('');
  // Cevap beklenen sohbet: kullanıcı başka sohbete geçse de cevap doğru sohbete yazılır
  private readonly pendingId = signal<string | undefined>(undefined);
  private readonly waiting = signal(false);
  protected readonly loading = computed(() => this.waiting() && this.pendingId() === this.store.activeId());
  protected readonly busy = computed(() => this.waiting());

  protected readonly canSend = computed(() => {
    const text = this.draft().trim();
    return text.length > 0 && text.length <= this.maxLength && !this.waiting();
  });

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  // Kenar çubuğu: masaüstünde açık/kapalı durumu ve genişlik saklanır; dar ekranda üstte açılan menü olur
  private readonly savedLayout = loadLayout();
  protected readonly isMobile = signal(false);
  protected readonly desktopOpen = signal(this.savedLayout.open);
  protected readonly mobileOpen = signal(false);
  protected readonly sidebarWidth = signal(this.savedLayout.width);
  protected readonly sidebarOpen = computed(() => (this.isMobile() ? this.mobileOpen() : this.desktopOpen()));
  protected readonly resizing = signal(false);
  protected readonly copiedId = signal<number | undefined>(undefined);
  protected readonly serverStatus = signal<'checking' | 'online' | 'offline'>('checking');

  constructor() {
    const media = window.matchMedia(MOBILE_QUERY);
    this.isMobile.set(media.matches);
    const onMedia = (e: MediaQueryListEvent) => this.isMobile.set(e.matches);
    media.addEventListener('change', onMedia);
    // Sunucu durumu açılışta ve 30 saniyede bir kontrol edilir
    this.checkHealth();
    const timer = setInterval(() => this.checkHealth(), HEALTH_INTERVAL_MS);
    inject(DestroyRef).onDestroy(() => {
      media.removeEventListener('change', onMedia);
      clearInterval(timer);
    });

    effect(() => {
      try {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify({ open: this.desktopOpen(), width: this.sidebarWidth() }));
      } catch {
        // Depolama kapalıysa ayar sadece bu oturumda geçerli olur
      }
    });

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

  private checkHealth(): void {
    this.chatService.health().subscribe({
      next: (res) => this.serverStatus.set(res.status === 'ok' ? 'online' : 'offline'),
      error: () => this.serverStatus.set('offline'),
    });
  }

  protected toggleSidebar(): void {
    if (this.isMobile()) this.mobileOpen.update((v) => !v);
    else this.desktopOpen.update((v) => !v);
  }

  protected closeOnMobile(): void {
    if (this.isMobile()) this.mobileOpen.set(false);
  }

  protected startResize(event: PointerEvent): void {
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    this.resizing.set(true);
    event.preventDefault();
  }

  protected onResize(event: PointerEvent): void {
    if (!this.resizing()) return;
    this.sidebarWidth.set(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(event.clientX))));
  }

  protected endResize(event: PointerEvent): void {
    if (!this.resizing()) return;
    (event.target as HTMLElement).releasePointerCapture(event.pointerId);
    this.resizing.set(false);
  }

  protected resetWidth(): void {
    this.sidebarWidth.set(DEFAULT_WIDTH);
  }

  protected sourceLabel(url: string): string {
    const u = new URL(url);
    return u.hostname + u.pathname;
  }

  protected askSuggestion(question: string): void {
    this.draft.set(question);
    this.send();
  }

  protected host(url: string): string {
    return new URL(url).hostname.replace(/^www\./, '');
  }

  protected async copy(message: ChatMessage): Promise<void> {
    try {
      await navigator.clipboard.writeText(message.text);
      this.copiedId.set(message.id);
      setTimeout(() => {
        if (this.copiedId() === message.id) this.copiedId.set(undefined);
      }, 1500);
    } catch {
      // Pano izni yoksa sessizce geçilir
    }
  }

  // Hata mesajı silinir, aynı soru (önceki geçmişle) yeniden gönderilir; soru mesajı tekrar eklenmez
  protected retry(message: ChatMessage): void {
    const conversationId = this.store.activeId();
    if (!conversationId || !message.retryOf || this.waiting()) return;
    const list = this.messages();
    const index = list.findIndex((m) => m.id === message.id);
    const history = this.toHistory(list.slice(0, Math.max(0, index - 1)));
    this.store.removeMessage(conversationId, message.id);
    this.request(conversationId, message.retryOf, history);
  }

  protected send(): void {
    if (!this.canSend()) return;

    const question = this.draft().trim();
    const history = this.toHistory(this.messages());
    const conversationId = this.store.addMessage(this.store.activeId(), { role: 'user', text: question });
    this.draft.set('');
    this.request(conversationId, question, history);
  }

  private request(conversationId: string, question: string, history: HistoryTurn[]): void {
    this.pendingId.set(conversationId);
    this.waiting.set(true);

    this.chatService.ask(question, history).subscribe({
      next: (res) => {
        this.serverStatus.set('online');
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
        this.checkHealth();
        this.store.addMessage(conversationId, {
          role: 'assistant',
          text: toUserMessage(err),
          isError: true,
          retryOf: question,
        });
        this.waiting.set(false);
      },
    });
  }

  private toHistory(list: ChatMessage[]): HistoryTurn[] {
    return list
      .filter((m) => !m.isError)
      .slice(-MAX_HISTORY_TURNS)
      .map((m) => ({ role: m.role, content: m.text.slice(0, MAX_HISTORY_CONTENT) }));
  }
}