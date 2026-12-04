import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { AngularFirestore } from 'angularfire2/firestore';
import { AngularFireAuth } from 'angularfire2/auth';
import { ILista } from '../structures/lista';
import { writeDocument } from './write-document';


@Injectable()
export class ListService {
    public lists: Observable<ILista[]>;

    constructor(private afs: AngularFirestore, private afAuth: AngularFireAuth) {
        this.lists = this.afAuth.authState.pipe(
            switchMap(user => user
                ? this.forUser(user.uid) : of([] as ILista[]))
        );
    }

    forUser(uid: string): Observable<ILista[]> {
        return this.collection(uid).snapshotChanges().pipe(
                    map(actions => actions.map(item => ({
                        ...item.payload.doc.data() as ILista,
                        id: item.payload.doc.id
                    })))
                );
    }

    private collection(uid: string) {
        return this.afs.collection('users').doc(uid).collection<ILista>('list');
    }

    async add(list: ILista): Promise<{ id: string }> {
        const user = this.afAuth.auth.currentUser;
        if (!user) {
            return Promise.reject(new Error('Inicia sesión antes de crear una lista.'));
        }
        const title = list.title.trim();
        if (!title) {
            return Promise.reject(new Error('Escribe el nombre de la lista.'));
        }
        const id = list.id || this.afs.createId();
        list.id = id;
        await writeDocument(user, this.afs, '/list/' + id, {
            title: { stringValue: title },
            deadline: list.deadline ? { timestampValue: new Date(list.deadline).toISOString() } : { nullValue: null }
        }, true);
        return { id };
    }
}