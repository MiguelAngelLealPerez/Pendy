import { Injectable } from '@angular/core';
import { AngularFireAuth } from 'angularfire2/auth';
import { IUser } from '../structures/users';
import { writeDocument } from './write-document';

@Injectable()
export class UserServices {
    constructor(private auth: AngularFireAuth) {}

    async add(profile: IUser): Promise<void> {
        const user = this.auth.auth.currentUser;
        if (!user || user.uid !== profile.uid) { throw new Error('Vuelve a iniciar sesión para guardar tu perfil.'); }
        await writeDocument(user, '', {
            uid: { stringValue: user.uid },
            email: user.email ? { stringValue: user.email } : { nullValue: null }
        });
    }
}