import { Component, computed, inject, input, signal } from '@angular/core';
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
  protected readonly query = signal('');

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

  protected remove(event: Event, id: string): void {
    event.stopPropagation();
    this.store.remove(id);
  }
}