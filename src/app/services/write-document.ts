import { from } from 'rxjs';
import { ajax } from 'rxjs/ajax';
import { switchMap, timeout } from 'rxjs/operators';
import { environment } from '../../environments/environment';

type Value = { integerValue: string } | { stringValue: string } | { timestampValue: string } | { nullValue: null };

export async function writeDocument(
    user: { uid: string, getIdToken(): Promise<string> },
    suffix: string, fields: { [key: string]: Value }, stampCreation = false
): Promise<void> {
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
    } catch (error) {
        if (error.status === 403) { throw { code: 'permission-denied' }; }
        if (error.name === 'TimeoutError' || error.status === 0) {
            throw new Error('No se recibió la confirmación de Firestore. Revisa la conexión y pulsa Reintentar.');
        }
        throw new Error(error.response && error.response.error ? error.response.error.message : error.message);
    }
}