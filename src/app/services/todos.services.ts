import { Injectable } from '@angular/core';
import { AngularFirestore } from 'angularfire2/firestore';
import { AngularFireAuth } from 'angularfire2/auth';
import { Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { ITodo, TStatus } from '../structures/todos';
import { writeDocument } from './write-document';


@Injectable()
export class TodoService {
    constructor(private afs: AngularFirestore, private afAuth: AngularFireAuth) {}
    private collection(uid: string, listId: string) {
        return this.afs.collection('users').doc(uid)
            .collection('list').doc(listId).collection<ITodo>('todos');
    }

    getFromlist(listId: string): Observable<ITodo[]> {
        return this.afAuth.authState.pipe(
            switchMap(user => user && listId
                ? this.forUserList(user.uid, listId) : of([] as ITodo[]))
        );
    }

    forUserList(uid: string, listId: string): Observable<ITodo[]> {
        return this.collection(uid, listId).snapshotChanges().pipe(
                    map(actions => actions.map(item => ({
                        ...item.payload.doc.data() as ITodo,
                        id: item.payload.doc.id
                    })).filter(todo => todo.status === TStatus.Created))
                );
    }

    async add(listId: string, todo: ITodo): Promise<'local' | 'server'> {
        const user = this.afAuth.auth.currentUser;
        if (!user || !listId) {
            return Promise.reject(new Error('Inicia sesión y selecciona una lista.'));
        }
        const content = (todo.content || '').trim();
        if (!content) {
            return Promise.reject(new Error('Escribe el pendiente.'));
        }
        const id = todo.id || this.afs.createId();
        todo.id = id;
        return writeDocument(user, this.afs, '/list/' + listId + '/todos/' + id, {
            content: { stringValue: content },
            description: { stringValue: todo.description || '' },
            status: { integerValue: String(TStatus.Created) },
            deadline: todo.deadline ? { timestampValue: new Date(todo.deadline).toISOString() } : { nullValue: null }
        }, true, true);
    }
    
    update(listId: string, todo: ITodo): Promise<void> {
        const user = this.afAuth.auth.currentUser;
        if (!user || !listId || !todo.id) {
            return Promise.reject(new Error('Inicia sesión y selecciona un pendiente válido.'));
        }
        const changes: any = { status: todo.status };
        if (todo.deadline !== undefined) { changes.deadline = todo.deadline; }
        return this.collection(user.uid, listId).doc(todo.id).update(changes);
    }
}
