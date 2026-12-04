// Regression checks with mocked Firebase; no credentials or network required.
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const ts = require('typescript');
const { BehaviorSubject, of, throwError } = require('rxjs');

function load(file, dependencies) {
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017, experimentalDecorators: true }
    }).outputText;
    const exports = {};
    vm.runInNewContext(source, {
        exports, clearTimeout, setTimeout, localStorage: { setItem() {} }, window: { dispatchEvent() {} }, Event: class {},
        require: name => {
            if (name === '@angular/core') { return { Injectable: () => target => target, Component: () => target => target, HostListener: () => () => {} }; }
            if (Object.prototype.hasOwnProperty.call(dependencies, name)) { return dependencies[name]; }
            return require(name);
        }
    }, { filename: file });
    return exports;
}

async function run() {
    const streams = {};
    const writes = [];
    const updates = [];
    const firestore = {
        persistenceEnabled$: of(false),
        createId: () => 'generated',
        collection: path => ({
            doc: id => ({
                update: data => { updates.push({ path: path + '/' + id, data }); return Promise.resolve(); },
                collection: name => firestore.collection(path + '/' + id + '/' + name)
            }),
            snapshotChanges: () => streams[path] || (streams[path] = new BehaviorSubject([])),
            add: data => { writes.push({ path, data }); return Promise.resolve({ id: 'created' }); }
        })
    };
    const auth = { authState: new BehaviorSubject(null), auth: { currentUser: null } };
    function signIn(uid) {
        const user = uid ? { uid, email: uid + '@example.test', getIdToken: async () => 'test-token' } : null;
        auth.auth.currentUser = user;
        auth.authState.next(user);
    }
    const firebase = { firestore: { FieldValue: { serverTimestamp: () => 'server-time' } } };
    let denied = false;
    const { writeDocument } = load('src/app/services/write-document.ts', {
        'firebase/app': firebase,
        'firebase/firestore': {},
        '../../environments/environment': { environment: { firebase: { projectId: 'test' } } },
        'rxjs/ajax': { ajax: { post: (url, body, headers) => {
            assert(url.endsWith('/databases/(default)/documents:commit'));
            assert.equal(headers.Authorization, 'Bearer test-token');
            if (denied) { return throwError({ status: 403 }); }
            const write = body.writes[0];
            const path = write.update.name.split('/documents/')[1];
            writes.push({ path, data: write.update.fields });
            return of({});
        } } }
    });
    // A phone reporting connectivity must still accept drafts before any server acknowledgement.
    const cached = new Map();
    const persistentDb = { persistenceEnabled$: of(true), firestore: { doc: path => ({
        set(data) { cached.set(path, data); return new Promise(() => {}); },
        get() { return Promise.resolve({ exists: cached.has(path) }); }
    }) } };
    const offlineUser = { uid: 'offline', getIdToken() { throw Error('Network must not be required'); } };
    await writeDocument(offlineUser, persistentDb, '/list/a', { title: { stringValue: 'Agenda' } }, true);
    await writeDocument(offlineUser, persistentDb, '/list/a/todos/b', { status: { integerValue: '0' } }, true);
    assert.equal(cached.get('users/offline/list/a').title, 'Agenda');
    assert.equal(cached.get('users/offline/list/a/todos/b').status, 0);
    const deps = {
        './write-document': { writeDocument },
        'firebase/app': firebase,
        'firebase/firestore': {},
        '../structures/todos': load('src/app/structures/todos.ts', {})
    };
    const { ListService } = load('src/app/services/list.services.ts', deps);
    const { TodoService } = load('src/app/services/todos.services.ts', deps);
    const lists = new ListService(firestore, auth);
    const todos = new TodoService(firestore, auth);
    let visibleLists, visibleTodos;
    const listSubscription = lists.lists.subscribe(items => visibleLists = items);
    const todoSubscription = todos.getFromlist('list1').subscribe(items => visibleTodos = items);
    assert.equal(visibleLists.length, 0);
    await assert.rejects(lists.add({ title: 'Example' }), /Inicia/);
    await assert.rejects(todos.add('list1', { content: 'Example' }), /Inicia/);

    signIn('alice');
    const listPath = 'users/alice/list';
    const todoPath = listPath + '/list1/todos';
    const action = (id, data) => ({ payload: { doc: { id, data: () => data } } });
    streams[listPath].next([action('list1', { title: 'Example' })]);
    streams[todoPath].next([
        action('todo1', { content: 'Task', status: 0 }),
        action('done', { content: 'Completed task', status: 1 })
    ]);
    assert.equal(visibleLists[0].id, 'list1');
    assert.equal(visibleTodos[0].content, 'Task');
    assert.equal(visibleTodos.length, 1);
    const deadline = new Date('2026-12-01T18:00:00Z');
        const draft = { title: '  New list  ', deadline };
    denied = true;
    await assert.rejects(lists.add(draft), error => error.code === 'permission-denied');
    denied = false;
    assert.equal((await lists.add(draft)).id, draft.id);
    firestore.persistenceEnabled$ = of(true);
    const task = { content: '  New task  ', description: '', status: 0, deadline };
    denied = true;
    await assert.rejects(todos.add('list1', task), error => error.code === 'permission-denied');
    const retryId = task.id;
    denied = false;
    assert.equal(await todos.add('list1', task), 'server');
    assert.equal(task.id, retryId);
    assert.equal(writes[1].data.status.integerValue, '0');
    assert.equal(writes[0].path, listPath + '/generated');
    assert.equal(writes[0].data.title.stringValue, 'New list');
    assert.equal(writes[1].path, todoPath + '/' + retryId);
    assert.equal(writes[1].data.content.stringValue, 'New task');
    assert.equal(writes[0].data.deadline.timestampValue, deadline.toISOString());
    assert.equal(writes[1].data.deadline.timestampValue, deadline.toISOString());
    await todos.update('list1', { id: 'todo1', status: 1, deadline });
    assert.equal(updates[0].path, todoPath + '/todo1');
    assert.equal(updates[0].data.deadline, deadline);
    assert.equal(updates[0].data.status, 1);
    await todos.update('list1', { id: 'todo1', status: 1 });
    assert.equal(Object.prototype.hasOwnProperty.call(updates[1].data, 'deadline'), false);
    await assert.rejects(lists.add({ title: ' ' }), /nombre/);
    await assert.rejects(todos.add('list1', { content: ' ' }), /pendiente/);

    signIn('bob');
    assert.equal(visibleLists.length, 0);
    assert.equal(visibleTodos.length, 0);
    streams[listPath].next([action('old', { title: 'Private' })]);
    streams[todoPath].next([action('old', { content: 'Private' })]);
    assert.equal(visibleLists.length, 0);
    assert.equal(visibleTodos.length, 0);
    await todos.add('list1', { content: 'Bob task', description: '', status: 0 });
    assert.equal(writes[2].path, 'users/bob/list/list1/todos/generated');
    assert.equal(writes[2].data.deadline.nullValue, null);
    signIn(null);
    assert.equal(visibleLists.length, 0);
    assert.equal(visibleTodos.length, 0);
    listSubscription.unsubscribe();
    todoSubscription.unsubscribe();

    const { AuthGuards } = load('src/app/guards/auth.guard.services.ts', {});
    let destination;
    const guard = new AuthGuards(auth, { navigate: (...args) => destination = args });
    guard.canActivate({}, { url: '/lists/list1' }).subscribe(allowed => assert.equal(allowed, false));
    assert.equal(destination[0][0], '/login');
    assert.equal(destination[1].queryParams.returnUrl, '/lists/list1');
    signIn('alice');
    guard.canActivate({}, { url: '/' }).subscribe(allowed => assert.equal(allowed, true));


    const { UserServices } = load('src/app/services/user.services.ts', deps);
    await new UserServices(auth).add(auth.auth.currentUser);
    assert.equal(writes[writes.length - 1].path, 'users/alice');
    assert.equal(writes[writes.length - 1].data.email.stringValue, 'alice@example.test');

    const { AuthService } = load('src/app/services/auth.services.ts', {
        firebase: { auth: { GoogleAuthProvider: class {} } }, 'firebase/auth': {}
    });
    const login = new AuthService({
        auth: { signInWithPopup: () => Promise.reject(new Error('Popup closed')) }
    });
    await assert.rejects(login.login(), /Popup closed/);
    const { AppComponent } = load('src/app/base/app.component.ts', {
        '../../environments/environment': {},
        '../services/write-document': { confirmQueuedDocument() {} },
        '../services/firebase-error': { firebaseError: error => error.message }
    });
    const saved = [];
    let rejectWrite = true;
    const app = new AppComponent(auth, {}, { add: async profile => {
        if (rejectWrite) { throw new Error('Firestore denied'); }
        saved.push(profile.uid);
    }}, {}, { connect() {} });
    app.ngOnInit();
    await new Promise(setImmediate);
    assert.equal(app.profileError, 'Firestore denied');
    rejectWrite = false;
    await app.saveProfile(auth.auth.currentUser);
    signIn(null);
    signIn('bob');
    assert.deepEqual(saved, ['alice', 'bob']);
    app.ngOnDestroy();
    console.log('PASS: private paths, list/task writes and reads, deadlines, updates, status filtering, validation, account switching, logout, guards, login errors.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
