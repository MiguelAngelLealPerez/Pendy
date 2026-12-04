import { Injectable, NgZone } from '@angular/core';
import { combineLatest, of, Subscription } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { ListService } from './list.services';
import { TodoService } from './todos.services';

interface Reminder {
    key: string;
    listId: string;
    listTitle: string;
    title: string;
    due: Date;
}

@Injectable({ providedIn: 'root' })
export class DeadlineReminders {
    upcoming: Reminder[] = [];
    tomorrow: Reminder[] = [];
    unread = false;
    panelOpen = false;
    error = '';
    loading = false;
    private all: Reminder[] = [];
    private uid = '';
    private seen = new Set<string>();
    private subscription = Subscription.EMPTY;
    private midnight: any;

    constructor(private lists: ListService, private todos: TodoService, private zone: NgZone) {}

    connect(uid: string) {
        this.subscription.unsubscribe();
        clearTimeout(this.midnight);
        this.uid = uid;
        this.panelOpen = false;
        this.all = [];
        this.seen.clear();
        this.error = '';
        this.loading = !!uid;
        this.refresh();
        if (!uid) { return; }
        try { this.seen = new Set(JSON.parse(localStorage.getItem('pendy-due:' + uid) || '[]') as string[]); }
        catch (_) { this.seen.clear(); }

        this.subscription = this.lists.forUser(uid).pipe(switchMap(lists => {
            const streams = lists.map(list => this.todos.forUserList(uid, list.id!).pipe(map(tasks =>
                tasks.filter(task => !!task.deadline).map(task => {
                    const raw = task.deadline;
                    const due = new Date(raw.toDate ? raw.toDate() : raw);
                    return { key: list.id + '/' + task.id + '/' + due.getTime(), listId: list.id!,
                        listTitle: list.title, title: task.content, due };
                })
            )));
            return streams.length ? combineLatest(streams) : of([] as Reminder[][]);
        })).subscribe(groups => {
            this.all = ([] as Reminder[]).concat(...groups);
            this.loading = false;
            this.refresh();
        }, () => {
            this.loading = false;
            this.error = 'No se pudieron consultar los vencimientos de tus listas.';
        });
        this.scheduleMidnight();
    }

    private scheduleMidnight() {
        const next = new Date();
        next.setHours(24, 0, 0, 0);
        this.zone.runOutsideAngular(() => {
            this.midnight = setTimeout(() => this.zone.run(() => {
                this.refresh();
                this.scheduleMidnight();
            }), next.getTime() - Date.now());
        });
    }

    refresh(now = new Date()) {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        this.upcoming = this.all.filter(item => item.due >= start && item.due < end)
            .sort((a, b) => a.due.getTime() - b.due.getTime());
        this.tomorrow = this.upcoming.filter(item => item.due.toDateString() === next.toDateString());
        this.unread = this.upcoming.some(item => !this.seen.has(item.key));
        if (this.panelOpen && this.unread) { this.markRead(this.upcoming); }
    }

    markRead(items: Reminder[]) {
        items.forEach(item => this.seen.add(item.key));
        this.unread = this.upcoming.some(item => !this.seen.has(item.key));
        // Keep only active reminders in the stored read history.
        const keys = this.upcoming.filter(item => this.seen.has(item.key)).map(item => item.key);
        try { localStorage.setItem('pendy-due:' + this.uid, JSON.stringify(keys)); } catch (_) {}
    }
}