const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const path = require('path');

// Ajusta esta URL mediante variable de entorno WISPHUB_API_URL en el servidor
const API_CONSULTA_URL = process.env.WISPHUB_API_URL || '';

const client = new Client({
    authStrategy: new LocalAuth({
        dataPath: path.join(__dirname, '.wwebjs_auth')
    }),
    puppeteer: {
        headless: true,
        executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu'
        ]
    }
});

const chatsPausados = new Map();
const esperandoCedula = new Set();
const TIEMPO_PAUSA_MS = 2 * 60 * 60 * 1000; // 2 horas de pausa para atención humana

client.on('qr', (qr) => {
    console.log('Escanea este QR con el WhatsApp de soporte de Fiber Fast:');
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('✅ Bot de Fiber Fast conectado y listo.');
});

client.on('auth_failure', (msg) => {
    console.error('❌ Error de autenticación:', msg);
});

client.on('disconnected', (reason) => {
    console.log('⚠️ Bot desconectado:', reason);
});

async function consultarSaldoWispHub(cedula) {
    if (!API_CONSULTA_URL) return null;
    try {
        const { data } = await axios.get(`${API_CONSULTA_URL}?cedula=${encodeURIComponent(cedula)}`, {
            timeout: 8000
        });
        return data;
    } catch (err) {
        console.error('Error consultando WispHub:', err.message);
        return null;
    }
}

client.on('message', async (msg) => {
    if (msg.from.endsWith('@g.us') || msg.from === 'status@broadcast') return;

    const chatId = msg.from;
    const texto = (msg.body || '').trim();
    const ahora = Date.now();

    if (chatsPausados.has(chatId)) {
        if (ahora < chatsPausados.get(chatId)) {
            if (texto === '0' || texto.toLowerCase() === 'menu') {
                chatsPausados.delete(chatId);
            } else {
                return;
            }
        } else {
            chatsPausados.delete(chatId);
        }
    }

    if (esperandoCedula.has(chatId)) {
        if (texto === '0' || texto.toLowerCase() === 'menu') {
            esperandoCedula.delete(chatId);
        } else {
            const cedula = texto.replace(/\D/g, '');
            if (cedula.length < 6) {
                await msg.reply('Por favor envía una *cédula válida* (solo números) o escribe *0* para volver al menú.');
                return;
            }
            esperandoCedula.delete(chatId);

            const info = await consultarSaldoWispHub(cedula);
            if (info && (info.saldo !== undefined || info.cliente)) {
                await msg.reply(
                    `📄 *Resultado Fiber Fast*\n` +
                    `• Titular: *${info.cliente || 'Cliente'}*\n` +
                    `• Estado: *${info.estado || 'Consultar'}*\n` +
                    `• Saldo: *${info.saldo || 'Ver en portal'}*\n` +
                    `Portal de pagos: https://fiberfast.com.co/page/portal\n\n` +
                    `_(Escribe *0* para volver al menú o *4* para un asesor)_`
                );
            } else {
                await msg.reply(
                    `📄 Consulta para cédula *${cedula}*:\n` +
                    `Ingresa aquí para ver tus facturas y pagar:\n` +
                    `https://fiberfast.com.co/page/portal\n\n` +
                    `_(Escribe *0* para volver al menú o *4* para un asesor)_`
                );
            }
            return;
        }
    }

    if (texto === '1') {
        esperandoCedula.add(chatId);
        await msg.reply(
            '📄 *Consulta de Factura y Saldo*\n' +
            'Escríbeme tu *número de cédula* para consultar tu estado o entra directo a:\n' +
            'https://fiberfast.com.co/page/portal'
        );
    } else if (texto === '2') {
        await msg.reply(
            '💳 *Medios de Pago y Fechas*\n' +
            '• *Etapa 1:* Corte día 20 / Vence día 30\n' +
            '• *Etapa 2:* Corte día 5 / Vence día 15\n' +
            'Paga en CobraNet, Refacil, Bancolombia o en https://fiberfast.com.co/page/portal\n\n' +
            '_(Escribe *0* para volver al menú)_'
        );
    } else if (texto === '3') {
        await msg.reply(
            '🛠️ *Soporte Técnico Rápido*\n' +
            '1. Verifica que la ONT tenga energía.\n' +
            '2. Desconéctala 15 segundos y vuelve a encender.\n' +
            '3. Revisa si la luz *LOS* está en rojo.\n\n' +
            'Si sigue sin servicio, escribe *4* con tu *nombre y barrio* para pasar con soporte.'
        );
    } else if (texto === '4' || texto.toLowerCase() === 'asesor') {
        chatsPausados.set(chatId, ahora + TIEMPO_PAUSA_MS);
        await msg.reply(
            '👨‍💻 Listo, te estoy pasando con un asesor de *Fiber Fast*.\n' +
            'Indícanos tu *nombre, cédula y motivo*.\n' +
            '_(El bot queda en pausa para no interrumpir. Escribe *0* para volver al menú)._'
        );
    } else {
        await msg.reply(
            'Hola, bienvenido a *Fiber Fast* 🚀\n' +
            'Responde con el número de tu opción:\n\n' +
            '1️⃣ Consultar factura o saldo\n' +
            '2️⃣ Medios de pago y fechas de corte\n' +
            '3️⃣ Soporte técnico (ONT / sin internet)\n' +
            '4️⃣ Hablar con un asesor'
        );
    }
});

client.initialize();