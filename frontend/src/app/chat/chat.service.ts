import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, TimeoutError, timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import { ChatResponse, HistoryTurn } from './chat.models';

const REQUEST_TIMEOUT_MS = 180_000;
const HEALTH_TIMEOUT_MS = 5_000;

@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly http = inject(HttpClient);
  private readonly chatUrl = `${environment.apiUrl}/chat`;
  private readonly healthUrl = `${environment.apiUrl}/health`;

  ask(question: string, history: HistoryTurn[]): Observable<ChatResponse> {
    return this.http
      .post<ChatResponse>(this.chatUrl, { question, history })
      .pipe(timeout(REQUEST_TIMEOUT_MS));
  }

  health(): Observable<{ status: string }> {
    return this.http.get<{ status: string }>(this.healthUrl).pipe(timeout(HEALTH_TIMEOUT_MS));
  }
}

export function toUserMessage(err: unknown): string {
  if (err instanceof TimeoutError) {
    return 'Cevap çok uzun sürdü. Lütfen tekrar deneyin.';
  }
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) {
      return 'Sunucuya ulaşılamadı. Lütfen biraz sonra tekrar deneyin.';
    }
    const body = err.error as { error?: unknown } | null;
    if (typeof body?.error === 'string') return body.error;
  }
  return 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
}