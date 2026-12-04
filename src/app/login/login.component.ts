import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../services/auth.services';
import { firebaseError } from '../services/firebase-error';

@Component({
    selector: 'login',
    templateUrl: 'login.component.html'
})
export class LoginComponent implements OnInit, OnDestroy {
    private today = new Date();
    day = this.today.getDate();
    month = this.today.toLocaleDateString('es-MX', { month: 'long' });
    weekday = this.today.toLocaleDateString('es-MX', { weekday: 'long' });
    busy = false;
    error = '';

    private session: Subscription;

    constructor(private auth: AuthService, private router: Router) {}

    ngOnInit(): void {
        this.session = this.auth.getuser().subscribe(() => {
            this.router.navigateByUrl('/', { replaceUrl: true });
        });
    }

    ngOnDestroy(): void {
        this.session.unsubscribe();
    }

    login(): void {
        if (!navigator.onLine) { this.error = 'Conéctate a internet para iniciar sesión con Google por primera vez en esta app.'; return; }
        if (this.busy) { return; }
        this.busy = true;
        this.error = '';
        this.auth.login().then(() => { this.busy = false; }).catch(error => {
            this.busy = false;
            this.error = firebaseError(error);
        });
    }
}
