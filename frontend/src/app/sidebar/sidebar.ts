import { Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { Conversation } from '../chat/chat.models';
import { ConversationStore } from '../chat/conversation.store';

interface Group {
  label: string;
  items: Conversation[];
}

const DAY = 86_400_000;

function groupLabel(ts: number, todayStart: number): string {
  if (ts >= todayStart) return 'Bugün';
  if (ts >= todayStart - DAY) return 'Dün';
  if (ts >= todayStart - 7 * DAY) return 'Son 7 gün';
  return 'Daha eski';
}

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
})
export class Sidebar {
  protected readonly store = inject(ConversationStore);
  readonly busy = input(false);
  // Sohbet seçilince ya da yeni sohbet açılınca: dar ekranda menü kapansın diye
  readonly picked = output<void>();
  protected readonly query = signal('');
  protected readonly logoVisible = signal(true);
  protected readonly confirmClear = signal(false);
  private readonly guide = viewChild<ElementRef<HTMLDialogElement>>('guide');
  private readonly settings = viewChild<ElementRef<HTMLDialogElement>>('settings');

  // Arama başlıkta ve mesajlarda yapılır; sonuçlar tarihe göre gruplanır
  protected readonly groups = computed<Group[]>(() => {
    const q = this.query().trim().toLocaleLowerCase('tr');
    const todayStart = new Date().setHours(0, 0, 0, 0);
    const groups: Group[] = [];
    for (const c of this.store.conversations()) {
      const hit =
        !q ||
        c.title.toLocaleLowerCase('tr').includes(q) ||
        c.messages.some((m) => m.text.toLocaleLowerCase('tr').includes(q));
      if (!hit) continue;
      const label = groupLabel(c.updatedAt, todayStart);
      const group = groups.find((g) => g.label === label);
      if (group) group.items.push(c);
      else groups.push({ label, items: [c] });
    }
    return groups;
  });

  protected onSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected newChat(): void {
    this.store.newConversation();
    this.picked.emit();
  }

  protected open(id: string): void {
    this.store.select(id);
    this.picked.emit();
  }

  protected openGuide(): void {
    this.guide()?.nativeElement.showModal();
  }

  protected openSettings(): void {
    this.confirmClear.set(false);
    this.settings()?.nativeElement.showModal();
  }

  protected close(dialog: HTMLDialogElement): void {
    dialog.close();
  }

  // İlk tıklama onay ister, ikincisi bütün sohbetleri siler
  protected clearAll(): void {
    if (!this.confirmClear()) {
      this.confirmClear.set(true);
      return;
    }
    this.store.clearAll();
    this.confirmClear.set(false);
    this.settings()?.nativeElement.close();
  }

  protected remove(event: Event, id: string): void {
    event.stopPropagation();
    this.store.remove(id);
  }
}