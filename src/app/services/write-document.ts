import { AngularFirestore } from 'angularfire2/firestore';


import { from } from 'rxjs';
import { ajax } from 'rxjs/ajax';
import { switchMap, timeout } from 'rxjs/operators';
import { environment } from '../../environments/environment';

type Value = { integerValue: string } | { stringValue: string } | { timestampValue: string } | { nullValue: null };

async function queueDocument(afs: AngularFirestore, path: string, fields: { [key: string]: Value }, stamp: boolean) {
    if (!await afs.persistenceEnabled$.toPromise()) {
        throw new Error('Este navegador no pudo activar el almacenamiento sin conexión. Vuelve a conectarte para guardar.');
    }
    const data: { [field: string]: string | number | Date | null } = {};
    Object.keys(fields).forEach(key => {
        const value = fields[key];
        if ('timestampValue' in value) { data[key] = new Date(value.timestampValue); }
        else if ('integerValue' in value) { data[key] = Number(value.integerValue); }
        else if ('stringValue' in value) { data[key] = value.stringValue; }
        else { data[key] = null; }
    });
    if (stamp) { data.createdAt = new Date(); }
    const ref = afs.firestore.doc(path);
    const confirmation = ref.set(data, { merge: true });
    // SDK operations run in order. The cache read observes the persisted local mutation.
    const local = ref.get({ source: 'cache' }).then(snapshot => {
        if (!snapshot.exists) { throw new Error('No se pudo guardar el cambio en este dispositivo.'); }
    });
    await Promise.race([local, confirmation]);
    if (path.indexOf('/list/') !== -1) {
        localStorage.setItem('pendy-sync:' + path, '1');
        window.dispatchEvent(new Event('pendy-queued'));
    }
    confirmation.catch(error => window.dispatchEvent(new CustomEvent('agenda-sync-error', { detail: error })));
}

export async function confirmQueuedDocument(afs: AngularFirestore, user: { uid: string, getIdToken(): Promise<string> }, path: string) {
    const parts = path.split('/');
    if (parts[0] !== 'users' || parts[1] !== user.uid || parts[2] !== 'list' ||
        !(parts.length === 4 || (parts.length === 6 && parts[4] === 'todos'))) {
        throw new Error('Ruta de sincronización inválida.');
    }
    const database = 'projects/' + environment.firebase.projectId + '/databases/(default)';
    const headers = { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' };
    const root = 'https://firestore.googleapis.com/v1/' + database + '/documents';
    const documentUrl = root + '/' + parts.map(encodeURIComponent).join('/');
    // Existing records can have newer edits. Never overwrite them during recovery.
    try {
        await ajax.get(documentUrl + '?mask.fieldPaths=createdAt', headers).pipe(timeout(15000)).toPromise();
        return;
    } catch (error) {
        if (error.status !== 404) { throw error; }
    }
    const cached = await afs.firestore.doc(path).get({ source: 'cache' });
    if (!cached.exists) { throw new Error('No se encontró la copia local que debe sincronizarse.'); }
    const data = cached.data()!;
    const fields: { [key: string]: Value } = {};
    Object.keys(data).forEach(key => {
        const v = data[key];
        if (v == null) { fields[key] = { nullValue: null }; }
        else if (typeof v === 'string') { fields[key] = { stringValue: v }; }
        else if (typeof v === 'number') { fields[key] = { integerValue: String(v) }; }
        else { fields[key] = { timestampValue: (v.toDate ? v.toDate() : v).toISOString() }; }
    });
    const write = { update: { name: database + '/documents/' + path, fields }, currentDocument: { exists: false } };
    try {
        await ajax.post(root + ':commit', { writes: [write] }, headers).pipe(timeout(15000)).toPromise();
    } catch (error) {
        if (error.status !== 409 && error.status !== 400) { throw error; }
        // The SDK or another tab may have created the same ID in the meantime.
        await ajax.get(documentUrl + '?mask.fieldPaths=createdAt', headers).pipe(timeout(15000)).toPromise();
    }
}
export async function writeDocument(
    user: { uid: string, getIdToken(): Promise<string> },
    afs: AngularFirestore, suffix: string, fields: { [key: string]: Value }, stampCreation = false, confirmOnline = false
): Promise<'local' | 'server'> {
    const path = 'users/' + user.uid + suffix;
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    if (offline || (!confirmOnline && suffix && await afs.persistenceEnabled$.toPromise())) {
        await queueDocument(afs, path, fields, stampCreation);
        return 'local';
    }
    const database = 'projects/' + environment.firebase.projectId + '/databases/(default)';
    const name = database + '/documents/users/' + user.uid + suffix;
    const write = {
        update: { name, fields },
        updateMask: { fieldPaths: Object.keys(fields) },
        updateTransforms: stampCreation ? [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] : []
    };
    try {
        await from(user.getIdToken()).pipe(
            switchMap(token => ajax.post(
                'https://firestore.googleapis.com/v1/' + database + '/documents:commit',
                { writes: [write] },
                { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
            )),
            timeout(20000)
        ).toPromise();
        return 'server';
    } catch (error) {
        if (error.status === 403) { throw { code: 'permission-denied' }; }
        if (error.name === 'TimeoutError' || error.status === 0 || error.code === 'auth/network-request-failed') {
            await queueDocument(afs, path, fields, stampCreation);
        return 'local';
        }
        throw new Error(error.response && error.response.error ? error.response.error.message : error.message);
    }
}