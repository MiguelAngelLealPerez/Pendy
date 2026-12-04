import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, switchMap, tap } from 'rxjs/operators';
import { ITodo } from '../../structures/todos';
import { TodoService } from '../../services/todos.services';
import { firebaseError } from '../../services/firebase-error';
import { trigger, transition, query, style, stagger, animate } from '@angular/animations';

@Component({
    selector: 'list',
    templateUrl: 'list.component.html',
    animations: [
        trigger('enterState',[
            transition('*=>*',[
                query('todo-card:leave',[
                    animate('200ms ease', style({opacity:0, transform:'translateX(-100px)'}))
                ], {optional:true}),
                query('todo-card:enter',[
                    style({opacity:0, transform:'translateY(-100%)'}),
                    stagger(50,[animate('200ms ease',
                    style({opacity:1, transform:'translateY(0)'}))])
                ], {optional:true})
            ])
        ])
    ]
})

export class ListComponent implements OnInit {
    public listId !: string;
    public todos !: Observable<ITodo[]>;
    error = '';

    selected = new Date();
    weekdays = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
    days: Date[] = [];
    byDay = new Map<string, ITodo[]>();
    nextDue: ITodo[] = [];
    month = '';
    selectedLabel = '';
    quarter = 1;

    private dateOf(todo: ITodo): Date {
        const raw = todo.deadline;
        return new Date(raw && typeof raw.toDate === 'function' ? raw.toDate() : raw || NaN);
    }

    selectDay(date: Date) {
        this.selected = date;
        this.month = date.toLocaleDateString('es-MX', { month: 'long' });
        this.selectedLabel = date.toLocaleDateString('es-MX', { weekday: 'long', month: 'long' });
        this.quarter = Math.floor(date.getMonth() / 3) + 1;
        const first = new Date(date.getFullYear(), date.getMonth(), 1);
        const offset = (first.getDay() + 6) % 7;
        const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
        this.days = Array.from({ length: Math.ceil((offset + last) / 7) * 7 }, (_, i) =>
            new Date(date.getFullYear(), date.getMonth(), 1 - offset + i));
    }

    changeMonth(step: number) {
        this.selectDay(new Date(this.selected.getFullYear(), this.selected.getMonth() + step, 1));
    }

    goToday() { this.selectDay(new Date()); }

    dueLabel(todo: ITodo) {
        return this.dateOf(todo).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }

    private indexDeadlines(items: ITodo[]) {
        this.byDay.clear();
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const dated = items.filter(item => !isNaN(this.dateOf(item).getTime()))
            .sort((a, b) => this.dateOf(a).getTime() - this.dateOf(b).getTime());
        dated.forEach(item => {
            const key = this.dateOf(item).toDateString();
            if (!this.byDay.has(key)) { this.byDay.set(key, []); }
            this.byDay.get(key)!.push(item);
        });
        this.nextDue = dated.filter(item => this.dateOf(item) >= today).slice(0, 3);
    }

    trackTodoObjects = (index: number, obj: ITodo): string => obj.id!;

    constructor(private route: ActivatedRoute, private todoS: TodoService) {}

    ngOnInit(): void { 
        this.goToday();
        this.listId = this.route.snapshot.params.id;
        this.todos = this.route.paramMap.pipe(switchMap(params => {
            this.listId = params.get('id')!;
            this.error = '';
            return this.todoS.getFromlist(this.listId).pipe(catchError(error => {
                this.error = firebaseError(error);
                return of([] as ITodo[]);
            }));
        }), tap(items => this.indexDeadlines(items)));
    }
}
