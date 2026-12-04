import {Component, HostListener} from '@angular/core';
import { environment } from '../../environments/environment';
import { DeadlineReminders } from '../services/deadline-reminders';
import { Subscription } from 'rxjs';
import { confirmQueuedDocument } from '../services/write-document';
import { UserServices } from '../services/user.services';
import { firebaseError } from '../services/firebase-error';
import { Router } from '@angular/router';
import { AngularFirestore } from 'angularfire2/firestore';
import { AngularFireAuth } from 'angularfire2/auth';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html' ,
  styles: []
})
export class AppComponent {
  panel = false;
  busy = false;
  message = '';
  token = '';
  supported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;

  @HostListener('window:task-notification', ['$event'])
  receive(event: CustomEvent) {
    this.message = event.detail || 'Recibiste una notificación.';
    this.panel = true;
    this.reminders.panelOpen = true;
    this.reminders.refresh();
  }

  togglePanel() {
    this.panel = !this.panel;
    this.reminders.panelOpen = this.panel;
    if (this.panel) { this.reminders.refresh(); }
  }

  offline = typeof navigator !== 'undefined' && !navigator.onLine;
  syncError = '';

  @HostListener('window:online')
  @HostListener('window:offline')
  networkChanged() {
    this.offline = !navigator.onLine;
    this.watchQueued();
  }

  @HostListener('window:agenda-sync-error', ['$event'])
  syncFailed(event: CustomEvent) {
    this.syncError = firebaseError(event.detail);
  }

  profileError = '';
  private session: Subscription;
  private profileAttempt = 0;

  async saveProfile(user: { uid: string, email: string | null } | null) {
    const attempt = ++this.profileAttempt;
    this.profileError = '';
    if (!user) { return; }
    try {
      await this.users.add({ uid: user.uid, email: user.email });
    } catch (error) {
      if (attempt === this.profileAttempt) { this.profileError = firebaseError(error); }
    }
  }

  syncMessage = '';
  private activeUid = '';
  private generation = 0;
  private running = false;
  private timer: any;
  private successTimer: any;

  @HostListener('window:focus')
  @HostListener('window:pendy-queued')
  async watchQueued() {
    if (!this.activeUid || typeof localStorage === 'undefined' || this.running) { return; }
    const prefix = 'pendy-sync:users/' + this.activeUid + '/list/';
    const pending = () => Object.keys(localStorage).filter(key => key.indexOf(prefix) === 0);
    const keys = pending();
    if (!keys.length) { return; }
    clearTimeout(this.timer);
    clearTimeout(this.successTimer);
    this.syncMessage = 'Cambios guardados en este dispositivo. Pendientes de sincronización.';
    if (this.offline) { return; }
    const user = this.afAuth.auth.currentUser;
    if (!user || user.uid !== this.activeUid) { return; }
    this.running = true;
    const generation = this.generation;
    this.syncError = '';
    try {
      for (const key of keys) {
        if (generation !== this.generation) { return; }
        try {
          await confirmQueuedDocument(this.afs, user, key.substr('pendy-sync:'.length));
          if (generation === this.generation) { localStorage.removeItem(key); }
        } catch (error) {
          if (generation === this.generation) {
            this.syncError = error.status === 403 ? firebaseError({ code: 'permission-denied' }) :
              'Firestore no confirmó todos los cambios. Se volverá a intentar automáticamente.';
          }
        }
      }
    } finally {
      if (generation === this.generation) {
        this.running = false;
        if (pending().length) {
          this.timer = setTimeout(() => this.watchQueued(), 15000);
        } else {
          this.syncError = '';
          this.syncMessage = 'Conectado a internet. Se agregaron los registros con éxito.';
          this.successTimer = setTimeout(() => this.syncMessage = '', 4000);
        }
      }
    }
  }

  private clearWatches() {
    this.generation++;
    this.running = false;
    clearTimeout(this.timer);
    clearTimeout(this.successTimer);
  }
  ngOnDestroy() {
    this.clearWatches();
    this.reminders.connect('');
    this.session.unsubscribe();
  }

  ngOnInit() {
    this.session = this.afAuth.authState.subscribe(user => {
      this.clearWatches();
      this.syncMessage = '';
      this.syncError = '';
      this.activeUid = user ? user.uid : '';
      this.panel = false;
      this.reminders.connect(this.activeUid);
      this.watchQueued();
      this.saveProfile(user);
    });
    this.resumeNotifications();
  }

  @HostListener('window:task-push-ready')
  resumeNotifications() {
    if (this.enabled && (window as any).taskPush) {
      (window as any).taskPush.listen(environment.firebase).catch(() => {});
    }
  }

  get enabled(): boolean {
    return this.supported && Notification.permission === 'granted' && localStorage.getItem('push-enabled') === 'yes';
  }

  async showPushToken() {
    this.busy = true;
    try {
      this.token = await (window as any).taskPush.token(environment.firebase, environment.vapidPublicKey);
    } catch (error) {
      this.message = 'No se pudo obtener el token: ' + (error.code || error.message);
    } finally { this.busy = false; }
  }

  async togglePush() {
    this.busy = true;
    this.message = '';
    try {
      const push = (window as any).taskPush;
      if (this.enabled) {
        await push.disable(environment.firebase, environment.vapidPublicKey);
        localStorage.removeItem('push-enabled');
        this.token = '';
      } else {
        this.token = await push.enable(environment.firebase, environment.vapidPublicKey);
        localStorage.setItem('push-enabled', 'yes');
      }
    } catch (error) {
      this.message = Notification.permission === 'denied'
        ? 'Las notificaciones están bloqueadas. Cambia el permiso en los ajustes de este sitio.'
        : !environment.vapidPublicKey
          ? 'No se pudo activar Firebase Messaging. Falta configurar la clave pública VAPID de Pendy.'
          : 'Firebase Messaging no pudo completar la operación (' + (error.code || error.message || 'error desconocido') + ').';
    } finally {
      this.busy = false;
    }
  }

  constructor(public afAuth: AngularFireAuth, private router: Router, private users: UserServices, private afs: AngularFirestore, public reminders: DeadlineReminders){}

  logout(){
    this.afAuth.auth.signOut().then(() => {
      this.router.navigate(['/login']);
    });
  }
}
