
/* =====================================
   FUTBOLÍN - LÓGICA DEL CHAT
===================================== */

// Elementos del DOM
const formulario = document.getElementById("formulario-chat");
const campoMensaje = document.getElementById("mensaje");
const botonEnviar = document.getElementById("boton-enviar");
const mensajes = document.getElementById("mensajes");
const zonaChat = document.querySelector(".zona.de.chat");
const estadoChat = document.getElementById("estado-chat");

// Configuración
const MAX_CARACTERES = 500;
const TIEMPO_ESPERA = 1500;
const TIMEOUT = 30000;

// Variables de sesión
let sessionIdMemoria = null;
let ultimoEnvio = 0;
let enviando = false;


// Generar un identificador único
function generarId() {
    if (typeof crypto !== "undefined" &&
        typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }

    return Date.now() + "-" +
        Math.random().toString(36).substring(2);
}


// Obtener o crear la sesión
function obtenerSessionId() {
    try {
        const guardado = localStorage.getItem("futbolin_session");

        if (guardado) {
            return guardado;
        }

        sessionIdMemoria = generarId();

        localStorage.setItem(
            "futbolin_session",
            sessionIdMemoria
        );

        return sessionIdMemoria;

    } catch (error) {
        if (!sessionIdMemoria) {
            sessionIdMemoria = generarId();
        }

        return sessionIdMemoria;
    }
}


// Identificador único durante la conversación
const sessionId = obtenerSessionId();


// Crear mensajes de manera segura
function agregarMensaje(texto, tipo) {
    const burbuja = document.createElement("div");

    burbuja.classList.add("mensaje", tipo);
    burbuja.textContent = texto;

    mensajes.appendChild(burbuja);

    zonaChat.scrollTop = zonaChat.scrollHeight;

    return burbuja;
}


// Actualizar estado visual
function cambiarEstado(texto, estado = "") {
    estadoChat.textContent = texto;
    estadoChat.className = "estado-chat " + estado;
}


// Pausa entre envíos
function esperar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}


// Extraer la respuesta de Make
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
        return texto;
    }
}


// Habilitar o deshabilitar controles
function bloquearEntrada(bloquear) {
    campoMensaje.disabled = bloquear;
    botonEnviar.disabled = bloquear;

    document.querySelectorAll(".opcion").forEach(opcion => {
        opcion.disabled = bloquear;
    });
}


// Enviar mensaje al webhook
async function enviarMensaje(mensaje) {

    if (enviando) return;

    mensaje = mensaje.trim();

    if (!mensaje) return;

    if (mensaje.length > MAX_CARACTERES) {
        cambiarEstado("El mensaje supera los 500 caracteres.", "error");
        return;
    }

    enviando = true;
    bloquearEntrada(true);

    agregarMensaje(mensaje, "usuario");

    campoMensaje.value = "";
    cambiarEstado("Futbolín está pensando...");

    // Mantener una pausa mínima entre solicitudes
    const espera = TIEMPO_ESPERA - (Date.now() - ultimoEnvio);

    if (ultimoEnvio > 0 && espera > 0) {
        await esperar(espera);
    }

    let controlador = null;
    let temporizador = null;

    try {

        // Comprobar que exista la URL del webhook
        if (
            typeof WEBHOOK_URL === "undefined" ||
            !WEBHOOK_URL ||
            WEBHOOK_URL.includes("ACA VA")
        ) {
            throw new Error("WEBHOOK_NO_CONFIGURADO");
        }

        // Preparar solicitud
        controlador = new AbortController();

        temporizador = setTimeout(() => {
            controlador.abort();
        }, TIMEOUT);

        ultimoEnvio = Date.now();

        const datos = {
            sessionId: sessionId,
            mensaje: mensaje,
            fecha: new Date().toISOString()
        };

        const respuesta = await fetch(WEBHOOK_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(datos),
            signal: controlador.signal
        });

        // Leer respuesta como texto
        const texto = await respuesta.text();

        // Comprobar errores HTTP
        if (!respuesta.ok) {
            throw new Error("HTTP_" + respuesta.status);
        }

        // Interpretar respuesta
        const resultado = interpretarRespuesta(texto);

        agregarMensaje(resultado, "agente");

        cambiarEstado("Respuesta recibida.", "exito");

    } catch (error) {

        let mensajeError = "";

        if (error.message === "WEBHOOK_NO_CONFIGURADO") {

            mensajeError =
                "Falta pegar la URL de tu webhook en config.js";

        } else if (error.name === "AbortError") {

            mensajeError =
                "Tiempo agotado. Make tardó más de 30 segundos en responder.";

        } else if (error.message.startsWith("HTTP_")) {

            const codigo = error.message.replace("HTTP_", "");

            mensajeError =
                `Make respondió con error (código ${codigo}). ` +
                "Revisá que tu escenario esté en Active o que hayas apretado Run once.";

        } else {

            mensajeError =
                "No se pudo conectar con Make. Revisá tu conexión y la URL del webhook.";
        }

        agregarMensaje(mensajeError, "agente error");

        cambiarEstado("Ocurrió un error.", "error");

    } finally {

        // Limpiar temporizador
        if (temporizador) {
            clearTimeout(temporizador);
        }

        // Restablecer controles
        enviando = false;
        bloquearEntrada(false);

        campoMensaje.focus();

        zonaChat.scrollTop = zonaChat.scrollHeight;
    }
}


// Enviar mediante el formulario
formulario.addEventListener("submit", function(evento) {

    evento.preventDefault();

    enviarMensaje(campoMensaje.value);
});


// Enviar con Enter y permitir saltos de línea con Shift + Enter
campoMensaje.addEventListener("keydown", function(evento) {

    if (evento.key === "Enter" && !evento.shiftKey) {
        evento.preventDefault();
        formulario.requestSubmit();
    }
});


// Ajustar altura del campo de escritura
campoMensaje.addEventListener("input", function() {

    if (campoMensaje.value.length > MAX_CARACTERES) {
        campoMensaje.value =
            campoMensaje.value.substring(0, MAX_CARACTERES);
    }

    campoMensaje.style.height = "auto";

    campoMensaje.style.height =
        Math.min(campoMensaje.scrollHeight, 120) + "px";
});


// Opciones rápidas de conversación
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
