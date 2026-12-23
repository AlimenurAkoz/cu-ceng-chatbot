import { Injectable, computed, effect, signal } from '@angular/core';
import { ChatMessage, Conversation } from './chat.models';

const STORAGE_KEY = 'ceng-asistan.sohbetler.v1';
const MAX_CONVERSATIONS = 50;
const TITLE_LENGTH = 40;

function load(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? (data as Conversation[]) : [];
  } catch {
    return [];
  }
}

const makeTitle = (text: string) =>
  text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH).trimEnd()}…` : text;

// Sohbetler tarayıcıda (localStorage) tutulur; sunucuya gönderilmez
@Injectable({ providedIn: 'root' })
export class ConversationStore {
  private readonly list = signal<Conversation[]>(load());
  readonly activeId = signal<string | undefined>(undefined);

  readonly conversations = computed(() => [...this.list()].sort((a, b) => b.updatedAt - a.updatedAt));
  readonly active = computed(() => this.list().find((c) => c.id === this.activeId()));

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.list()));
      } catch {
        // Depolama dolu ya da kapalı: sohbet bu oturumda yine çalışır
      }
    });
  }

  newConversation(): void {
    this.activeId.set(undefined);
  }

  select(id: string): void {
    this.activeId.set(id);
  }

  remove(id: string): void {
    this.list.update((list) => list.filter((c) => c.id !== id));
    if (this.activeId() === id) this.activeId.set(undefined);
  }

  removeMessage(conversationId: string, messageId: number): void {
    this.list.update((list) =>
      list.map((c) => (c.id === conversationId ? { ...c, messages: c.messages.filter((m) => m.id !== messageId) } : c)),
    );
  }

  clearAll(): void {
    this.list.set([]);
    this.activeId.set(undefined);
  }

  // İlk mesajda sohbet oluşturulur, başlığı ilk sorudan alınır; dönen değer sohbetin kimliğidir
  addMessage(conversationId: string | undefined, message: Omit<ChatMessage, 'id'>): string {
    const now = Date.now();
    const existing = conversationId ? this.list().find((c) => c.id === conversationId) : undefined;
    if (!existing) {
      const id = crypto.randomUUID();
      const conversation: Conversation = {
        id,
        title: makeTitle(message.text),
        createdAt: now,
        updatedAt: now,
        messages: [{ ...message, id: 1 }],
      };
      this.list.update((list) => [conversation, ...list].slice(0, MAX_CONVERSATIONS));
      this.activeId.set(id);
      return id;
    }
    this.list.update((list) =>
      list.map((c) =>
        c.id === existing.id
          ? { ...c, updatedAt: now, messages: [...c.messages, { ...message, id: Math.max(0, ...c.messages.map((m) => m.id)) + 1 }] }
          : c,
      ),
    );
    return existing.id;
  }
}