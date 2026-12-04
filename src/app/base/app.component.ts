import {Component, HostListener} from '@angular/core';
import { environment } from '../../environments/environment';
import { Subscription } from 'rxjs';
import { UserServices } from '../services/user.services';
import { firebaseError } from '../services/firebase-error';
import { Router } from '@angular/router';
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

  ngOnDestroy() {
    this.session.unsubscribe();
  }

  ngOnInit() {
    this.session = this.afAuth.authState.subscribe(user => this.saveProfile(user));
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
        : 'No se pudo completar la operación. Revisa la conexión y la configuración de Firebase Messaging.';
    } finally {
      this.busy = false;
    }
  }

  constructor(public afAuth: AngularFireAuth, private router: Router, private users: UserServices){}

  logout(){
    this.afAuth.auth.signOut().then(() => {
      this.router.navigate(['/login']);
    });
  }
}
