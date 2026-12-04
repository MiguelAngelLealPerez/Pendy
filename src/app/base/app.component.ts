import {Component, HostListener} from '@angular/core';
import { environment } from '../../environments/environment';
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

  ngOnInit() {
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

  constructor(public afAuth: AngularFireAuth, private router: Router){}

  logout(){
    this.afAuth.auth.signOut().then(() => {
      this.router.navigate(['/login']);
    });
  }
}
