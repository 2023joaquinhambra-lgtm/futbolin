
/* ==========================================
   FUTBOLÍN - SCRIPT PRINCIPAL
========================================== */

// ELEMENTOS DEL DOM

const formulario = document.getElementById("formulario-chat");
const campoMensaje = document.getElementById("mensaje");
const botonEnviar = document.getElementById("boton-enviar");
const mensajes = document.getElementById("mensajes");
const zonaChat = document.querySelector(".zona.de.chat");
const estadoChat = document.getElementById("estado-chat");

// CONFIGURACIÓN

const MAX_CARACTERES = 500;
const PAUSA_MINIMA = 1500;
const TIEMPO_LIMITE = 30000;

// VARIABLES

let enviando = false;
let ultimoEnvio = 0;
let sessionIdMemoria = null;


// ==========================================
// SESIÓN
// ==========================================

function generarSessionId() {
    if (window.crypto && crypto.randomUUID) {
        return crypto.randomUUID();
    }

    return Date.now() + "-" +
        Math.random().toString(36).substring(2);
}

function obtenerSessionId() {
    try {
        const guardado = localStorage.getItem("futbolin_session");

        if (guardado) return guardado;

        const nuevo = generarSessionId();

        localStorage.setItem("futbolin_session", nuevo);

        return nuevo;

    } catch (error) {
        if (!sessionIdMemoria) {
            sessionIdMemoria = generarSessionId();
        }

        return sessionIdMemoria;
    }
}

// Se genera una sola vez al iniciar la aplicación.
const sessionId = obtenerSessionId();


// ==========================================
// INTERFAZ
// ==========================================

function agregarMensaje(texto, tipo) {
    const burbuja = document.createElement("div");

    burbuja.classList.add("mensaje", tipo);
    burbuja.textContent = texto;

    mensajes.appendChild(burbuja);

    zonaChat.scrollTop = zonaChat.scrollHeight;

    return burbuja;
}

function cambiarEstado(texto, tipo = "") {
    estadoChat.textContent = texto;
    estadoChat.className = "estado-chat " + tipo;
}

function bloquearEntrada(valor) {
    campoMensaje.disabled = valor;
    botonEnviar.disabled = valor;

    document.querySelectorAll(".opcion").forEach(opcion => {
        opcion.disabled = valor;
    });
}


// ==========================================
// INTERPRETAR RESPUESTA DE MAKE
// ==========================================

function interpretarRespuesta(texto) {

    if (!texto || !texto.trim()) {
        return "(respuesta vacía)";
    }

    try {
        const datos = JSON.parse(texto);

        if (
            datos !== null &&
            typeof datos === "object" &&
            !Array.isArray(datos)
        ) {
            const propiedades = [
                "response",
                "respuesta",
                "message",
                "mensaje"
            ];

            for (const propiedad of propiedades) {
                const valor = datos[propiedad];

                if (
                    typeof valor === "string" &&
                    valor.trim() !== ""
                ) {
                    return valor;
                }
            }

            return "Make respondió, pero sin el campo response";
        }

        return texto;

    } catch (error) {
        // Si no es JSON, mostrar el texto original.
        return texto;
    }
}


// ==========================================
// PAUSA ENTRE ENVÍOS
// ==========================================

function esperar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}


// ==========================================
// COMUNICACIÓN CON MAKE
// ==========================================

async function consultarMake(mensaje) {

    if (
        typeof WEBHOOK_URL === "undefined" ||
        !WEBHOOK_URL ||
        WEBHOOK_URL.includes("ACA VA")
    ) {
        throw new Error("WEBHOOK_NO_CONFIGURADO");
    }

    const controlador = new AbortController();

    let temporizador;

    // Promesa de timeout para controlar tanto
    // la petición como la lectura de su respuesta.
    const tiempoLimite = new Promise((resolve, reject) => {

        temporizador = setTimeout(() => {

            controlador.abort();

            reject(new Error("TIMEOUT"));

        }, TIEMPO_LIMITE);

    });

    try {

        const datos = {
            sessionId: sessionId,
            mensaje: mensaje,
            fecha: new Date().toISOString()
        };

        const peticion = fetch(WEBHOOK_URL, {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(datos),

            signal: controlador.signal
        });

        // Esperar respuesta HTTP o timeout.
        const respuesta = await Promise.race([
            peticion,
            tiempoLimite
        ]);

        if (!respuesta.ok) {
            throw new Error("HTTP_" + respuesta.status);
        }

        // Leer el cuerpo como texto.
        const lectura = respuesta.text();

        const texto = await Promise.race([
            lectura,
            tiempoLimite
        ]);

        return interpretarRespuesta(texto);

    } finally {

        clearTimeout(temporizador);

    }
}


// ==========================================
// ENVÍO DEL MENSAJE
// ==========================================

async function enviarMensaje(texto) {

    if (enviando) return;

    const mensaje = texto.trim();

    if (!mensaje) return;

    if (mensaje.length > MAX_CARACTERES) {
        cambiarEstado(
            "El mensaje no puede superar los 500 caracteres.",
            "error"
        );
        return;
    }

    enviando = true;

    bloquearEntrada(true);

    // Mostrar mensaje del usuario.
    agregarMensaje(mensaje, "usuario");

    campoMensaje.value = "";
    campoMensaje.style.height = "auto";

    cambiarEstado("Futbolín está pensando...", "cargando");

    try {

        // Respetar pausa mínima entre envíos.
        const tiempoTranscurrido = Date.now() - ultimoEnvio;

        const espera = PAUSA_MINIMA - tiempoTranscurrido;

        if (ultimoEnvio > 0 && espera > 0) {
            await esperar(espera);
        }

        ultimoEnvio = Date.now();

        // Consultar webhook.
        const respuesta = await consultarMake(mensaje);

        // Mostrar respuesta del agente.
        agregarMensaje(respuesta, "agente");

        cambiarEstado("Respuesta recibida.", "exito");

    } catch (error) {

        console.error("Error en Futbolín:", error);

        let mensajeError;

        if (error.message === "WEBHOOK_NO_CONFIGURADO") {

            mensajeError =
                "Falta pegar la URL de tu webhook en config.js";

        } else if (
            error.message === "TIMEOUT" ||
            error.name === "AbortError"
        ) {

            mensajeError =
                "Tiempo agotado. Make tardó más de 30 segundos en responder. " +
                "Revisá que tu escenario termine con Webhook response.";

        } else if (error.message.startsWith("HTTP_")) {

            const codigo = error.message.substring(5);

            mensajeError =
                `Make respondió con error (código ${codigo}). ` +
                "Revisá que tu escenario esté en Active o que hayas apretado Run once.";

        } else {

            mensajeError =
                "No se pudo conectar con Make. Revisá la URL del webhook, " +
                "tu conexión y los permisos CORS.";

        }

        agregarMensaje(mensajeError, "agente error");

        cambiarEstado("No se pudo completar la consulta.", "error");

    } finally {

        // Siempre recuperar la interfaz.
        enviando = false;

        bloquearEntrada(false);

        campoMensaje.focus();

        zonaChat.scrollTop = zonaChat.scrollHeight;

    }
}


// ==========================================
// EVENTOS
// ==========================================

// Enviar mediante el formulario.
formulario.addEventListener("submit", function(evento) {

    evento.preventDefault();

    enviarMensaje(campoMensaje.value);

});


// Enter envía; Shift + Enter agrega una línea.
campoMensaje.addEventListener("keydown", function(evento) {

    if (evento.key === "Enter" && !evento.shiftKey) {

        evento.preventDefault();

        formulario.requestSubmit();

    }

});


// Limitar caracteres y ajustar altura.
campoMensaje.addEventListener("input", function() {

    if (campoMensaje.value.length > MAX_CARACTERES) {

        campoMensaje.value =
            campoMensaje.value.substring(0, MAX_CARACTERES);

    }

    campoMensaje.style.height = "auto";

    campoMensaje.style.height =
        Math.min(campoMensaje.scrollHeight, 120) + "px";

});


// Botones de preguntas sugeridas.
document.querySelectorAll(".opcion").forEach(opcion => {

    opcion.addEventListener("click", function() {

        if (enviando) return;

        campoMensaje.value = opcion.dataset.prompt;

        campoMensaje.dispatchEvent(
            new Event("input")
        );

        campoMensaje.focus();

    });

});
