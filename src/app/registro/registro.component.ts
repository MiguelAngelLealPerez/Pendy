import { Component, OnInit } from '@angular/core';

import { IRegister } from '../structures/registers';

//Permite a la clase ejecutarse como componente
@Component({
    selector: 'registro',
    templateUrl: 'registro.component.html',
    })
    
//Declaracion
export class RegistroComponent implements OnInit {
    
    public register: IRegister = {name: '', email: '', password: ''};

    ngOnInit() : void {
        
    }
    save(){
        console.log(this.register);
    }
}