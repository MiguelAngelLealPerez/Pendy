import { AngularFirestore } from 'angularfire2/firestore';
import { Injectable } from '@angular/core';
import { AngularFireAuth } from 'angularfire2/auth';
import { IUser } from '../structures/users';
import { writeDocument } from './write-document';

@Injectable()
export class UserServices {
    constructor(private auth: AngularFireAuth, private afs: AngularFirestore) {}

    async add(profile: IUser): Promise<void> {
        const user = this.auth.auth.currentUser;
        if (!user || user.uid !== profile.uid) { throw new Error('Vuelve a iniciar sesión para guardar tu perfil.'); }
        await writeDocument(user, this.afs, '', {
            uid: { stringValue: user.uid },
            email: user.email ? { stringValue: user.email } : { nullValue: null }
        });
    }
}