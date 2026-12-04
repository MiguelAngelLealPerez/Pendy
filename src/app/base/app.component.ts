import {Component, HostListener} from '@angular/core';
import { environment } from '../../environments/environment';
import { Subscription } from 'rxjs';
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
  }

  offline = typeof navigator !== 'undefined' && !navigator.onLine;
  syncError = '';

  @HostListener('window:online')
  @HostListener('window:offline')
  networkChanged() {
    this.offline = !navigator.onLine;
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
  private watches = new Map<string, () => void>();
  private activeUid = '';

  @HostListener('window:pendy-queued')
  watchQueued() {
    if (!this.activeUid || typeof localStorage === 'undefined') { return; }
    const prefix = 'pendy-sync:users/' + this.activeUid + '/list/';
    Object.keys(localStorage).filter(key => key.indexOf(prefix) === 0).forEach(key => {
      if (this.watches.has(key)) { return; }
      this.syncMessage = 'Cambios guardados en este dispositivo. Pendientes de sincronización.';
      const finish = () => {
        const stop = this.watches.get(key);
        if (stop) { stop(); }
        this.watches.delete(key);
      };
      const stop = this.afs.firestore.doc(key.substr('pendy-sync:'.length)).onSnapshot(
        { includeMetadataChanges: true }, snapshot => {
          if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) { return; }
          localStorage.removeItem(key);
          finish();
          if (!snapshot.exists) { this.syncError = 'Firestore no confirmó el registro.'; }
          if (!this.watches.size) {
            this.syncMessage = snapshot.exists && !this.syncError ? 'Conectado a internet. Se agregaron los registros con éxito.' : '';
          }
        }, error => { finish(); this.syncMessage = ''; this.syncError = firebaseError(error); }
      );
      this.watches.set(key, stop);
    });
  }

  private clearWatches() {
    this.watches.forEach(stop => stop());
    this.watches.clear();
  }

  ngOnDestroy() {
    this.clearWatches();
    this.session.unsubscribe();
  }

  ngOnInit() {
    this.session = this.afAuth.authState.subscribe(user => {
      this.clearWatches();
      this.syncMessage = '';
      this.syncError = '';
      this.activeUid = user ? user.uid : '';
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

  constructor(public afAuth: AngularFireAuth, private router: Router, private users: UserServices, private afs: AngularFirestore){}

  logout(){
    this.afAuth.auth.signOut().then(() => {
      this.router.navigate(['/login']);
    });
  }
}
