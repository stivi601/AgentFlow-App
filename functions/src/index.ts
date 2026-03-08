import { onObjectFinalized } from 'firebase-functions/v2/storage';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import * as admin from 'firebase-admin';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import Groq from 'groq-sdk';
import axios from 'axios';
import { groqApiKey, openRouterApiKey } from './config';
import { splitAudio } from './audioUtils';

admin.initializeApp();
const db = admin.firestore();

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB safe threshold for Groq (limit is 25)

async function sendExpoPush(pushToken: string, title: string, body: string, data?: any) {
    if (!pushToken) return;
    try {
        await axios.post('https://exp.host/--/api/v2/push/send', {
            to: pushToken,
            sound: 'default',
            title,
            body,
            data,
        }, {
            headers: {
                Accept: 'application/json',
                'Accept-encoding': 'gzip, deflate',
                'Content-Type': 'application/json',
            }
        });
    } catch (e: any) {
        console.error('Expo push failed:', e.response?.data || e.message);
    }
}

async function transcribeChunk(client: Groq, filePath: string, retries = 2): Promise<string> {
    try {
        const stream = fs.createReadStream(filePath);
        const transcription = await client.audio.transcriptions.create({
            file: stream,
            model: 'whisper-large-v3',
            language: 'es', // Force Spanish or auto-detect
        });
        return transcription.text;
    } catch (error) {
        if (retries > 0) {
            console.warn(`Retry transcription for ${filePath}. Retries left: ${retries - 1}`);
            await new Promise(r => setTimeout(r, 2000));
            return transcribeChunk(client, filePath, retries - 1);
        }
        throw error;
    }
}

async function analyzeWithOpenRouter(transcript: string, apiKey: string): Promise<any> {
    const prompt = `A continuación te presento la transcripción de una reunión.
Eres un asistente ejecutivo experto.
Genera un resumen conciso y extrae una lista de tareas (accionables).
Responde SIEMPRE en formato JSON estricto con la siguiente estructura y sin markdown de código (\`\`\`json...):
{
  "resumen": "Resumen ejecutivo de la junta",
  "tareas": [
    { "titulo": "Descripción de la tarea", "importancia": "alta|media|baja", "fecha_limite": "fecha inferida o nula" }
  ]
}

TRANSCRIPCIÓN:
${transcript}`;

    try {
        const res = await axios.post(
            'https://api.groq.com/openai/v1/chat/completions',
            {
                model: 'llama-3.3-70b-versatile', // Fast and cheap for task extraction
                messages: [{ role: 'user', content: prompt }],
                response_format: { type: 'json_object' },
            },
            {
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
            }
        );
        return JSON.parse(res.data.choices[0].message.content || '{}');
    } catch (e) {
        console.error('OpenRouter Analysis error:', e);
        // Fallback logic here if needed, for now just throw
        throw e;
    }
}

export const processAudioFile = onObjectFinalized(
    {
        memory: '2GiB',
        timeoutSeconds: 540,
        secrets: [groqApiKey, openRouterApiKey],
    },
    async (event) => {
        const object = event.data;
        const filePath = object.name;
        const bucketName = object.bucket;

        if (!filePath?.startsWith('juntas_audio/')) {
            console.log('Ignorando archivo, no está en juntas_audio/');
            return;
        }

        // Extract juntaId from path: juntas_audio/{userId}/{juntaId}/audio.webm
        const parts = filePath.split('/');
        if (parts.length < 3) return;
        const juntaId = parts[2];
        const userId = parts[1];

        const tempFilePath = path.join(os.tmpdir(), path.basename(filePath));
        const bucket = admin.storage().bucket(bucketName);

        try {
            // 1. Update status to procesando
            const docRef = db.collection('juntas_audio').doc(juntaId);
            await docRef.update({
                estado: 'procesando',
                user_id: userId,
                updated_at: admin.firestore.FieldValue.serverTimestamp()
            });

            // 2. Download file
            console.log(`Downloading ${filePath} to ${tempFilePath}`);
            await bucket.file(filePath).download({ destination: tempFilePath });

            // 3. Setup Groq
            const groq = new Groq({ apiKey: groqApiKey.value().trim() });
            let finalTranscript = '';

            // 4. Chunking logic
            const fileStats = fs.statSync(tempFilePath);
            if (fileStats.size > MAX_FILE_SIZE_BYTES) {
                console.log(`File too big (${fileStats.size} bytes). Chunking...`);
                const chunkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chunks_'));

                try {
                    const chunks = await splitAudio(tempFilePath, chunkDir, 600); // 10 min segments
                    console.log(`Split into ${chunks.length} chunks`);

                    // Process chunks in parallel (max 3 at a time) to avoid rate limits
                    const results = [];
                    for (let i = 0; i < chunks.length; i += 3) {
                        const batch = chunks.slice(i, i + 3);
                        const batchResults = await Promise.all(
                            batch.map(async (chunk) => {
                                const text = await transcribeChunk(groq, chunk.filePath);
                                return { index: chunk.index, text };
                            })
                        );
                        results.push(...batchResults);
                    }

                    results.sort((a, b) => a.index - b.index);
                    finalTranscript = results.map(r => r.text).join(' ');

                } finally {
                    // Clean up chunks
                    fs.rmSync(chunkDir, { recursive: true, force: true });
                }
            } else {
                console.log('File size OK, transcribing directly.');
                finalTranscript = await transcribeChunk(groq, tempFilePath);
            }

            console.log('Transcription done. Analyzing...', finalTranscript.slice(0, 100));

            // 5. Analyze with AI
            const analysis = await analyzeWithOpenRouter(finalTranscript, openRouterApiKey.value().trim());

            // 6. Save results
            await docRef.update({
                estado: 'completado',
                transcripcion: finalTranscript,
                resumen: analysis.resumen || '',
                tareas_extraidas: analysis.tareas?.length || 0,
                updated_at: admin.firestore.FieldValue.serverTimestamp(),
            });

            // 7. Save tasks to subcollection or main collection
            if (analysis.tareas && Array.isArray(analysis.tareas)) {
                const batch = db.batch();
                analysis.tareas.forEach((t: any) => {
                    const tRef = db.collection('tareas').doc();
                    batch.set(tRef, {
                        user_id: userId,
                        junta_origen_id: juntaId,
                        titulo: t.titulo,
                        importancia: t.importancia || 'media',
                        fecha_limite: t.fecha_limite || null,
                        completada: false,
                        created_at: admin.firestore.FieldValue.serverTimestamp(),
                    });
                });
                await batch.commit();
            }

        } catch (error: any) {
            console.error('Error processing audio:', error);
            await db.collection('juntas_audio').doc(juntaId).update({
                estado: 'error',
                error_msg: error.message || 'Error desconocido'
            }).catch(console.error);
        } finally {
            // 8. Cleanup main downloaded file
            if (fs.existsSync(tempFilePath)) {
                fs.unlinkSync(tempFilePath);
            }
        }
    }
);

export const processQuickVoice = onObjectFinalized(
    {
        memory: '256MiB',
        timeoutSeconds: 60,
        secrets: [groqApiKey, openRouterApiKey],
    },
    async (event) => {
        const object = event.data;
        const filePath = object.name;

        if (!filePath?.startsWith('quick_voice/')) {
            return;
        }

        const bucketName = object.bucket;
        const parts = filePath.split('/');
        if (parts.length < 3) return;
        const userId = parts[1];
        const voiceId = parts[2]; // Unique ID per voice record

        const tempFilePath = path.join(os.tmpdir(), `quick_${path.basename(filePath)}`);
        const bucket = admin.storage().bucket(bucketName);

        try {
            await bucket.file(filePath).download({ destination: tempFilePath });

            const groq = new Groq({ apiKey: groqApiKey.value().trim() });
            const finalTranscript = await transcribeChunk(groq, tempFilePath);

            console.log('Voice Transcription done:', finalTranscript);

            // Get local timezone/time if sent in metadata, default to server UTC
            const localTimeStr = object.metadata?.localTime || new Date().toISOString();

            const prompt = `Analiza la siguiente instrucción de voz del usuario.
Determina si es una "tarea" o un "evento_calendario".
Extrae los detalles necesarios.
La fecha y hora local actual del dispositivo del usuario es: ${localTimeStr}
Importante: Resuelve las fechas y horas relativas (ej. "mañana a las 5", "el próximo lunes") en formato ISO 8601 estricto UTC (YYYY-MM-DDTHH:mm:ssZ). Si es necesario asume la zona horaria del dispositivo a partir del localTimeStr (que ya incluye el offset).

Responde SIEMPRE en formato JSON estricto y sin markdown de código:
{
  "tipo": "tarea" o "evento",
  "titulo": "Descripción clara de la tarea o evento",
  "importancia": "alta" | "media" | "baja",
  "fecha_inicio": "cadena YYYY-MM-DD o null",
  "hora_inicio": "cadena HH:mm (formato 24h) o null",
  "fecha_fin": "cadena YYYY-MM-DD o null (solo para eventos)"
}

INSTRUCCIÓN:
${finalTranscript}`;

            const res = await axios.post(
                'https://api.groq.com/openai/v1/chat/completions',
                {
                    model: 'llama-3.3-70b-versatile',
                    messages: [{ role: 'user', content: prompt }],
                    response_format: { type: 'json_object' },
                },
                {
                    headers: {
                        Authorization: `Bearer ${groqApiKey.value().trim()}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            const analysis = JSON.parse(res.data.choices[0].message.content || '{}');

            if (analysis.tipo === 'evento') {
                await db.collection('eventos_calendario').doc(voiceId).set({
                    user_id: userId,
                    titulo: analysis.titulo,
                    fecha_inicio: analysis.fecha_inicio || localTimeStr.substring(0, 10),
                    hora_inicio: analysis.hora_inicio || '12:00',
                    tipo: 'evento',
                    fuente: 'ia_voz',
                    color: '#6c5ce7',
                    created_at: admin.firestore.FieldValue.serverTimestamp(),
                });
            } else {
                await db.collection('tareas').doc(voiceId).set({
                    user_id: userId,
                    titulo: analysis.titulo,
                    importancia: analysis.importancia || 'media',
                    fecha_limite: analysis.fecha_inicio || null,
                    hora_limite: analysis.hora_inicio || null,
                    completada: false,
                    origen: 'ia_voz',
                    created_at: admin.firestore.FieldValue.serverTimestamp(),
                });
            }

            // Clean up from storage
            await bucket.file(filePath).delete().catch(e => console.error('Failed to rm fast storage:', e));

        } catch (error) {
            console.error('Error in quick voice:', error);
        } finally {
            if (fs.existsSync(tempFilePath)) {
                fs.unlinkSync(tempFilePath);
            }
        }
    }
);

// ────────────────────────────────────────────────────────
// Cloud Function: Generate personalized welcome message
// Triggers when a user completes onboarding
// ────────────────────────────────────────────────────────

export const generateWelcomeMessage = onDocumentWritten(
    {
        document: 'users/{userId}',
        secrets: [openRouterApiKey],
    },
    async (event) => {
        const after = event.data?.after?.data();
        const before = event.data?.before?.data();

        // Only trigger when onboarding just completed
        if (!after?.onboarding_completado || before?.onboarding_completado) {
            return;
        }

        const userId = event.params.userId;
        const profesion = after.profesion || 'profesional';
        const reto = after.reto_principal || 'organizar mi tiempo';
        const tono = after.tono_ia || 'amigable';

        const prompt = `Eres el nuevo Asistente Ejecutivo de la aplicación AgentFlow. El usuario acaba de completar su registro y está a punto de entrar a la pestaña "Hoy" por primera vez.

Contexto del Usuario:
- Profesión/Ocupación: ${profesion}
- Su mayor reto: ${reto}
- Tono que prefiere: ${tono}

Tu Tarea:
Escribe la primera interacción con el usuario. Necesito que me devuelvas exactamente dos cosas en formato JSON:

"push_notification": Un texto súper corto y atractivo (máximo 80 caracteres) para enviarle a su celular y hacer que abra la app. Debe reflejar su tono elegido.

"mensaje_chat": El primer mensaje que verá en la pantalla. Debe ser de máximo 3 líneas, demostrando sutilmente que entiendes a qué se dedica y cómo le vas a ayudar con su reto principal. Termina siempre con una pregunta rápida que lo invite a usar el micrófono o escribir su primer pendiente. No uses saludos genéricos como "¡Hola! Soy tu asistente Personal".

Responde SOLO con JSON válido, sin markdown:
{
  "push_notification": "...",
  "mensaje_chat": "..."
}`;

        try {
            const res = await axios.post(
                'https://api.groq.com/openai/v1/chat/completions',
                {
                    model: 'llama-3.3-70b-versatile',
                    messages: [{ role: 'user', content: prompt }],
                    response_format: { type: 'json_object' },
                },
                {
                    headers: {
                        Authorization: `Bearer ${groqApiKey.value().trim()}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            const welcome = JSON.parse(res.data.choices[0].message.content || '{}');

            await db.collection('users').doc(userId).update({
                welcome_message: {
                    push_notification: welcome.push_notification || '',
                    mensaje_chat: welcome.mensaje_chat || '',
                    generated_at: admin.firestore.FieldValue.serverTimestamp(),
                },
            });

            console.log(`Welcome message generated for user ${userId}`);

            const tokens = after?.pushTokens;
            if (tokens) {
                await sendExpoPush(
                    tokens,
                    '¡Hola! Soy tu asistente personal',
                    welcome.push_notification || 'Tu cuenta está lista',
                    { route: 'hoy' }
                );
                console.log('Successfully sent welcome push notification');
            }

        } catch (error) {
            console.error('Error generating welcome message:', error);
        }
    }
);

// ────────────────────────────────────────────────────────
// Cloud Function: Daily Morning Briefing (Scheduled)
// Runs every morning at 7:00 AM CST
// Sends a push notification with your day summary
// ────────────────────────────────────────────────────────

import { onSchedule } from 'firebase-functions/v2/scheduler';

export const dailyBriefingNotification = onSchedule(
    {
        schedule: '0 7 * * *', // Every day at 7:00 AM
        timeZone: 'America/Mexico_City',
        secrets: [openRouterApiKey],
    },
    async () => {
        console.log('Running daily briefing...');

        // Get all users who have push tokens
        const usersSnap = await db.collection('users')
            .where('pushTokens', '!=', null)
            .get();

        for (const userDoc of usersSnap.docs) {
            const userId = userDoc.id;
            const userData = userDoc.data();
            const pushToken = userData.pushTokens;
            const nombre = userData.displayName?.split(' ')[0] || 'ahí';
            const tono = userData.tono_ia || 'amigable';

            if (!pushToken) continue;

            try {
                // Get today's date string
                const now = new Date();
                const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

                // Count pending tasks
                const tasksSnap = await db.collection('tareas')
                    .where('user_id', '==', userId)
                    .where('completada', '==', false)
                    .get();

                const pendingTasks = tasksSnap.docs.map(d => d.data());
                const todayTasks = pendingTasks.filter(t => t.fecha_limite === todayStr);
                const overdueTasks = pendingTasks.filter(t => t.fecha_limite && t.fecha_limite < todayStr);

                // Count today's events
                const eventsSnap = await db.collection('eventos_calendario')
                    .where('user_id', '==', userId)
                    .where('fecha_inicio', '==', todayStr)
                    .get();

                // Get top priority task
                const importanceOrder = ['urgente', 'alta', 'media', 'baja'];
                const sorted = [...pendingTasks].sort((a, b) =>
                    importanceOrder.indexOf(a.importancia || 'baja') - importanceOrder.indexOf(b.importancia || 'baja')
                );
                const topTask = sorted[0]?.titulo || null;

                // Generate AI briefing message
                const briefingPrompt = `Eres un asistente ejecutivo personal con tono ${tono}.
Genera un briefing matutino ultra-corto (máximo 120 caracteres) para una push notification.

Datos del día:
- Nombre: ${nombre}
- Tareas pendientes hoy: ${todayTasks.length}
- Tareas vencidas: ${overdueTasks.length}
- Eventos hoy: ${eventsSnap.size}
- Total pendientes: ${pendingTasks.length}
- Tarea más importante: ${topTask || 'ninguna'}

El mensaje debe ser motivador, directo, y hacer que el usuario quiera abrir la app.
NO uses formato JSON, solo devuelve el texto plano del mensaje.`;

                const res = await axios.post(
                    'https://api.groq.com/openai/v1/chat/completions',
                    {
                        model: 'llama-3.3-70b-versatile',
                        messages: [{ role: 'user', content: briefingPrompt }],
                    },
                    {
                        headers: {
                            Authorization: `Bearer ${groqApiKey.value().trim()}`,
                            'Content-Type': 'application/json',
                        },
                    }
                );

                const briefingMsg = res.data.choices[0].message.content?.trim() || `Buenos días ${nombre}. Tienes ${pendingTasks.length} tareas pendientes.`;

                // Build notification title
                let title = `☀️ Buenos días, ${nombre}`;
                if (overdueTasks.length > 0) {
                    title = `⚠️ ${overdueTasks.length} tarea${overdueTasks.length > 1 ? 's' : ''} vencida${overdueTasks.length > 1 ? 's' : ''}`;
                }

                await sendExpoPush(pushToken, title, briefingMsg, { route: 'hoy' });

                // Save briefing to user doc for in-app display
                await db.collection('users').doc(userId).update({
                    daily_briefing: {
                        mensaje: briefingMsg,
                        fecha: todayStr,
                        tareas_pendientes: pendingTasks.length,
                        tareas_hoy: todayTasks.length,
                        tareas_vencidas: overdueTasks.length,
                        eventos_hoy: eventsSnap.size,
                        tarea_top: topTask,
                        generated_at: admin.firestore.FieldValue.serverTimestamp(),
                    },
                });

                console.log(`Briefing sent to ${nombre} (${userId})`);

            } catch (error) {
                console.error(`Error sending briefing to ${userId}:`, error);
            }
        }
    }
);

// ────────────────────────────────────────────────────────
// Cloud Function: Task Reminder Check (Scheduled)
// Runs every 2 hours, sends reminders for upcoming/overdue tasks
// ────────────────────────────────────────────────────────

export const taskReminderCheck = onSchedule(
    {
        schedule: '0 */2 9-21 * *', // Every 2 hours between 9AM-9PM
        timeZone: 'America/Mexico_City',
    },
    async () => {
        console.log('Running task reminder check...');

        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const currentHour = now.getHours();

        // Get all users
        const usersSnap = await db.collection('users')
            .where('pushTokens', '!=', null)
            .get();

        for (const userDoc of usersSnap.docs) {
            const userId = userDoc.id;
            const userData = userDoc.data();
            const pushToken = userData.pushTokens;
            const nombre = userData.displayName?.split(' ')[0] || '';

            if (!pushToken) continue;

            try {
                // Check for tasks due today that haven't been completed
                const tasksSnap = await db.collection('tareas')
                    .where('user_id', '==', userId)
                    .where('completada', '==', false)
                    .where('fecha_limite', '==', todayStr)
                    .get();

                const pendingToday = tasksSnap.size;

                // Only send if there are pending tasks and it's afternoon (2PM+)
                if (pendingToday > 0 && currentHour >= 14) {
                    // Check if we already sent a reminder today
                    const lastReminder = userData.last_task_reminder;
                    if (lastReminder === todayStr) continue;

                    const topTask = tasksSnap.docs[0]?.data()?.titulo || '';
                    const body = pendingToday === 1
                        ? `📋 Tienes pendiente: "${topTask}"`
                        : `📋 ${pendingToday} tareas para hoy. La más importante: "${topTask}"`;

                    await sendExpoPush(pushToken, `⏰ Recordatorio${nombre ? `, ${nombre}` : ''}`, body, { route: 'hoy' });

                    // Mark that we sent a reminder today
                    await db.collection('users').doc(userId).update({
                        last_task_reminder: todayStr,
                    });

                    console.log(`Task reminder sent to ${userId}: ${pendingToday} tasks`);
                }

                // Evening wrap-up (8PM)
                if (currentHour === 20) {
                    const completedSnap = await db.collection('tareas')
                        .where('user_id', '==', userId)
                        .where('completada', '==', true)
                        .get();

                    // Simple evening message
                    if (completedSnap.size > 0 || pendingToday > 0) {
                        const lastEvening = userData.last_evening_reminder;
                        if (lastEvening === todayStr) continue;

                        await sendExpoPush(pushToken, '🌙 Resumen del día', pendingToday > 0 ? `Quedan ${pendingToday} pendientes. ¿Replanificamos para mañana?` : '✅ ¡Todas las tareas del día completadas! Buen trabajo.', { route: 'hoy' });

                        await db.collection('users').doc(userId).update({
                            last_evening_reminder: todayStr,
                        });
                    }
                }

            } catch (error) {
                console.error(`Error checking reminders for ${userId}:`, error);
            }
        }
    }
);

// ────────────────────────────────────────────────────────
// Cloud Function: AI Task Decomposition
// Triggered when a task has descomponer_ia = true
// Breaks a big task into subtasks using AI
// ────────────────────────────────────────────────────────

export const aiDecomposeTask = onDocumentWritten(
    {
        document: 'tareas/{taskId}',
        secrets: [openRouterApiKey],
    },
    async (event) => {
        const after = event.data?.after?.data();
        const before = event.data?.before?.data();

        // Only trigger when descomponer_ia flag is set to true
        if (!after?.descomponer_ia || before?.descomponer_ia) {
            return;
        }

        const taskId = event.params.taskId;
        const userId = after.user_id;
        const titulo = after.titulo;
        const importancia = after.importancia || 'media';
        const fechaLimite = after.fecha_limite;

        console.log(`Decomposing task: "${titulo}" for user ${userId}`);

        try {
            // Mark as processing
            await db.collection('tareas').doc(taskId).update({
                descomponer_ia: false,
                descomponiendo: true,
            });

            const prompt = `Eres un experto en productividad y gestión de tareas.
Te doy una tarea grande o compleja. Descomponla en subtareas accionables y concretas.

TAREA PRINCIPAL: "${titulo}"
IMPORTANCIA: ${importancia}
FECHA LÍMITE: ${fechaLimite || 'Sin fecha'}

Reglas:
- Máximo 6 subtareas
- Cada subtarea debe ser una acción concreta (empezar con verbo)
- Ordénalas por secuencia lógica
- Estima tiempo en minutos para cada una
- Si la tarea principal tiene fecha límite, distribuye las subtareas antes de esa fecha

Responde en JSON estricto, sin markdown:
{
  "subtareas": [
    {
      "titulo": "Acción concreta",
      "tiempo_estimado_min": 30,
      "importancia": "alta|media|baja",
      "orden": 1
    }
  ],
  "tiempo_total_estimado_min": 120,
  "sugerencia": "Consejo breve de productividad para esta tarea"
}`;

            const res = await axios.post(
                'https://api.groq.com/openai/v1/chat/completions',
                {
                    model: 'llama-3.3-70b-versatile',
                    messages: [{ role: 'user', content: prompt }],
                    response_format: { type: 'json_object' },
                },
                {
                    headers: {
                        Authorization: `Bearer ${groqApiKey.value().trim()}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            const result = JSON.parse(res.data.choices[0].message.content || '{}');

            // Create subtasks in Firestore
            if (result.subtareas && Array.isArray(result.subtareas)) {
                const batch = db.batch();

                result.subtareas.forEach((sub: any, index: number) => {
                    const subRef = db.collection('tareas').doc();
                    batch.set(subRef, {
                        user_id: userId,
                        titulo: sub.titulo,
                        importancia: sub.importancia || importancia,
                        tiempo_estimado_min: sub.tiempo_estimado_min || 30,
                        orden: sub.orden || index + 1,
                        completada: false,
                        parent_task_id: taskId,
                        rama_id: after.rama_id || null,
                        origen: 'ia_descomposicion',
                        fecha_limite: fechaLimite || null,
                        created_at: admin.firestore.FieldValue.serverTimestamp(),
                    });
                });

                await batch.commit();
            }

            // Update parent task
            await db.collection('tareas').doc(taskId).update({
                descomponiendo: false,
                tiene_subtareas: true,
                subtareas_count: result.subtareas?.length || 0,
                tiempo_total_estimado_min: result.tiempo_total_estimado_min || null,
                sugerencia_ia: result.sugerencia || null,
            });

            // Send push notification
            const userDoc = await db.collection('users').doc(userId).get();
            const pushToken = userDoc.data()?.pushTokens;
            if (pushToken) {
                await sendExpoPush(
                    pushToken,
                    '🧠 Tarea descompuesta',
                    `"${titulo}" → ${result.subtareas?.length || 0} subtareas listas`,
                    { route: 'hoy' }
                );
            }

            console.log(`Task "${titulo}" decomposed into ${result.subtareas?.length || 0} subtasks`);

        } catch (error) {
            console.error('Error decomposing task:', error);
            await db.collection('tareas').doc(taskId).update({
                descomponiendo: false,
                descomponer_ia: false,
                error_descomposicion: 'Error al procesar con IA',
            });
        }
    }
);
