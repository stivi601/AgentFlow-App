import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TextInput,
    TouchableOpacity,
    Pressable,
    Animated,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
} from 'react-native';
import { Audio } from 'expo-av';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { db, auth } from '@/config/firebase';
import {
    collection,
    query,
    where,
    getDocs,
    getDoc,
    addDoc,
    updateDoc,
    doc,
    orderBy,
    serverTimestamp,
    onSnapshot,
    limit,
} from 'firebase/firestore';
import { useBranches } from '@/contexts/BranchContext';
import { useTimeTracking } from '@/contexts/TimeTrackingContext';

// ─── Quick Action Chips ───
const QUICK_ACTIONS = [
    { label: '📊 Mi productividad', prompt: 'Analiza mi productividad de esta semana' },
    { label: '📋 Planifica mi día', prompt: 'Planifica mi día de hoy basándote en mis tareas pendientes' },
    { label: '🧠 Descomponer tarea', prompt: 'Ayúdame a dividir mi tarea más importante en pasos' },
    { label: '⏰ Mis horas pico', prompt: '¿Cuáles son mis horas más productivas según mis datos?' },
    { label: '🔄 Reorganizar semana', prompt: 'Reorganiza mi semana para ser más eficiente' },
    { label: '💡 Sugerencias', prompt: 'Dame sugerencias para mejorar mi productividad' },
];

interface ChatMessage {
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp: Date;
    actions?: { label: string; action: string; taskId?: string }[];
}

function getLocalYYYYMMDD(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function AsistenteScreen() {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [inputText, setInputText] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const scrollRef = useRef<ScrollView>(null);
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const [isRecording, setIsRecording] = useState(false);
    const [recording, setRecording] = useState<Audio.Recording | null>(null);

    const { branches, activeBranch } = useBranches();
    const { getTodayMinutes, getWeekMinutes } = useTimeTracking();
    const todayMinutes = getTodayMinutes();
    const weekMinutes = getWeekMinutes();

    // Initial greeting
    useEffect(() => {
        const hour = new Date().getHours();
        let greeting = 'Buenas noches';
        if (hour < 12) greeting = 'Buenos días';
        else if (hour < 19) greeting = 'Buenas tardes';

        const user = auth.currentUser;
        const name = user?.displayName?.split(' ')[0] || '';

        setMessages([
            {
                id: 'welcome',
                role: 'assistant',
                content: `${greeting}${name ? `, ${name}` : ''}. Soy tu asistente personal. Puedo ayudarte a:\n\n• 📊 Analizar tu productividad\n• 📋 Planificar tu día/semana\n• 🧠 Descomponer tareas complejas\n• ⏰ Identificar tus horas más productivas\n• 💡 Darte sugerencias personalizadas\n\nPregúntame lo que necesites o usa los accesos rápidos. 👇`,
                timestamp: new Date(),
            },
        ]);

        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
        }).start();
    }, []);

    // Gather context for AI
    const gatherContext = useCallback(async () => {
        const userId = auth.currentUser?.uid;
        if (!userId) return '';

        const todayStr = getLocalYYYYMMDD();

        // Get tasks
        let tasksSnap;
        try {
            tasksSnap = await getDocs(
                query(collection(db, 'tareas'), where('user_id', '==', userId), orderBy('created_at', 'desc'), limit(50))
            );
        } catch (e: any) {
            console.error('AI Chat Error - Tareas query failed:', e.message);
            throw e;
        }
        const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

        const pendingTasks = tasks.filter((t: any) => !t.completada);
        const completedTasks = tasks.filter((t: any) => t.completada);
        const overdueTasks = pendingTasks.filter((t: any) => t.fecha_limite && t.fecha_limite < todayStr);
        const todayTasks = pendingTasks.filter((t: any) => t.fecha_limite === todayStr);

        // Get today's events
        let eventsSnap;
        try {
            eventsSnap = await getDocs(
                query(collection(db, 'eventos_calendario'), where('user_id', '==', userId), limit(20))
            );
        } catch (e: any) {
            console.error('AI Chat Error - Eventos query failed:', e.message);
            throw e;
        }
        const events = eventsSnap.docs.map((d) => d.data());
        const todayEvents = events.filter((e: any) => e.fecha_inicio === todayStr);

        const weekStart = new Date();
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        let sessionsSnap;
        try {
            sessionsSnap = await getDocs(
                query(collection(db, 'sesiones_tiempo'), where('user_id', '==', userId), limit(50))
            );
        } catch (e: any) {
            console.error('AI Chat Error - Sesiones query failed:', e.message);
            throw e;
        }
        const sessions = sessionsSnap.docs.map((d) => d.data());

        // Build branch stats
        const branchStats = branches.map((b) => ({
            nombre: b.nombre,
            emoji: b.emoji,
            total_tareas: b.total_tareas || 0,
            completadas: b.tareas_completadas || 0,
        }));

        // Build productivity analysis
        const completionsByHour: Record<number, number> = {};
        completedTasks.forEach((t: any) => {
            if (t.created_at?.toDate) {
                const hour = t.created_at.toDate().getHours();
                completionsByHour[hour] = (completionsByHour[hour] || 0) + 1;
            }
        });

        // Session analysis by hour
        const sessionsByHour: Record<number, number> = {};
        sessions.forEach((s: any) => {
            if (s.inicio?.toDate) {
                const hour = s.inicio.toDate().getHours();
                sessionsByHour[hour] = (sessionsByHour[hour] || 0) + (s.duracion_min || 0);
            }
        });

        return `
CONTEXTO DEL USUARIO (datos reales de su app):
---
Fecha actual: ${todayStr}
Hora actual: ${new Date().toLocaleTimeString('es-MX')}
Rama activa: ${activeBranch ? `${activeBranch.emoji} ${activeBranch.nombre}` : 'Ninguna'}

TAREAS:
- Total pendientes: ${pendingTasks.length}
- Completadas (recientes): ${completedTasks.length}
- Vencidas: ${overdueTasks.length}
- Para hoy: ${todayTasks.length}

Tareas pendientes (detalle):
${pendingTasks
                .slice(0, 15)
                .map((t: any) => `  • [${t.importancia || 'media'}] "${t.titulo}" (fecha: ${t.fecha_limite || 'sin fecha'})${t.tiene_subtareas ? ` [${t.subtareas_count} subtareas]` : ''}`)
                .join('\n')}

Tareas vencidas:
${overdueTasks.map((t: any) => `  • ⚠️ "${t.titulo}" (venció: ${t.fecha_limite})`).join('\n') || '  Ninguna'}

EVENTOS HOY:
${todayEvents.map((e: any) => `  • ${e.titulo} a las ${e.hora_inicio || '?'}`).join('\n') || '  Sin eventos'}

RAMAS (Proyectos):
${branchStats.map((b) => `  • ${b.emoji} ${b.nombre}: ${b.completadas}/${b.total_tareas} tareas`).join('\n')}

TIEMPO:
- Hoy: ${todayMinutes} minutos trabajados
- Esta semana: ${weekMinutes} minutos trabajados
- Horas con más actividad (completaciones): ${Object.entries(completionsByHour)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([h, c]) => `${h}:00 (${c} tareas)`)
                .join(', ') || 'Sin datos aún'}
- Sesiones por hora: ${Object.entries(sessionsByHour)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([h, m]) => `${h}:00 (${m}min)`)
                .join(', ') || 'Sin datos aún'}
---`;
    }, [branches, activeBranch, weekMinutes, todayMinutes]);

    const sendMessage = useCallback(
        async (text: string) => {
            if (!text.trim() || isLoading) return;

            const userMsg: ChatMessage = {
                id: Date.now().toString(),
                role: 'user',
                content: text.trim(),
                timestamp: new Date(),
            };

            setMessages((prev) => [...prev, userMsg]);
            setInputText('');
            setIsLoading(true);

            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

            try {
                const context = await gatherContext();

                // Get user preferences
                const userId = auth.currentUser?.uid;
                let tono = 'amigable y directo';
                if (userId) {
                    try {
                        const userDocSnap = await getDoc(
                            doc(db, 'users', userId)
                        );
                        if (userDocSnap.exists()) {
                            tono = userDocSnap.data()?.tono_ia || tono;
                        }
                    } catch (e: any) {
                        console.error('AI Chat Error - Users info query failed:', e.message);
                        throw e;
                    }
                }

                const systemPrompt = `Eres J.A.R.V.I.S., un asistente personal ejecutivo integrado en una app de productividad llamada AgentFlow.
Tu tono es: ${tono}.
Tienes acceso a los datos reales del usuario (abajo).
Responde siempre en español.

AHORA TIENES HERRAMIENTAS (TOOLS):
Tienes la capacidad de interactuar DIRECTAMENTE con el calendario y la base de datos del usuario. 
1. Si el usuario te pide programar, agendar, o crear un evento, USA la tool "create_event".
2. Si el usuario te pide revisar el calendario, buscar espacio o ver eventos de ciertos días (que no están ya en tu contexto), USA la tool "check_calendar". ¡Con esta función puedes checar todo dentro del calendario para darle opciones o asesoría!
3. Si el usuario quiere cambiar o reprogramar un evento, primero asegúrate de saber su ID (usando check_calendar si es necesario) y luego USA "update_event_time".
4. Eres capaz de "manipular perfectamente el calendario, tanto checarlo, dar asesoría y sugerencias de cambios".
(Nota: asume la hora/fecha actual del contexto para fechas relativas como "mañana").

Reglas:
1. Sé conciso pero útil. No repitas que usarás la herramienta, simplemente úsala.
2. Usa emojis estratégicamente (no excesivos).
3. Siempre informa al usuario qué hiciste exitosamente en el calendario cuando termines de usar la herramienta.
4. Si no puedes hacer algo, dilo honestamente y sugiere cómo hacerlo desde la app.

${context}`;

                const TOOLS = [
                    {
                        type: "function",
                        function: {
                            name: "create_event",
                            description: "Agenda o programa un nuevo evento o junta en el calendario del usuario. Úsalo SIEMPRE que el usuario pida agendar algo.",
                            parameters: {
                                type: "object",
                                properties: {
                                    titulo: { type: "string" },
                                    fecha_inicio: { type: "string", description: "Fecha del evento en formato YYYY-MM-DD" },
                                    hora_inicio: { type: "string", description: "Hora en formato HH:mm" },
                                    duracion_min: { type: "number", description: "Duración en minutos (ej. 60)" }
                                },
                                required: ["titulo", "fecha_inicio", "hora_inicio"]
                            }
                        }
                    },
                    {
                        type: "function",
                        function: {
                            name: "check_calendar",
                            description: "Obtiene los eventos del calendario del usuario en un rango de fechas específico. Útil para verificar si tiene tiempo libre o revisar su agenda y sugerir cambios.",
                            parameters: {
                                type: "object",
                                properties: {
                                    fecha_inicio: { type: "string", description: "YYYY-MM-DD" },
                                    fecha_fin: { type: "string", description: "YYYY-MM-DD (Puede ser omitido o igual al inicio)" }
                                },
                                required: ["fecha_inicio"]
                            }
                        }
                    },
                    {
                        type: "function",
                        function: {
                            name: "update_event",
                            description: "Modifica o reprograma la fecha, hora o título de un evento existente usando su ID.",
                            parameters: {
                                type: "object",
                                properties: {
                                    event_id: { type: "string", description: "El ID del evento a modificar" },
                                    nuevo_titulo: { type: "string", description: "Opcional. El nuevo título." },
                                    nueva_fecha: { type: "string", description: "Opcional. Nueva fecha YYYY-MM-DD" },
                                    nueva_hora: { type: "string", description: "Opcional. Nueva hora HH:mm" }
                                },
                                required: ["event_id"]
                            }
                        }
                    }
                ];

                const conversationHistory = messages
                    .filter((m) => m.role !== 'system')
                    .slice(-6)
                    .map((m) => ({
                        role: m.role,
                        content: m.content,
                    }));

                let currentMessagesForAI: any[] = [
                    { role: 'system', content: systemPrompt },
                    ...conversationHistory,
                    { role: 'user', content: text.trim() }
                ];

                let finalAiContent = '';
                let keepCalling = true;
                let iteration = 0;

                while (keepCalling && iteration < 4) {
                    iteration++;

                    const reqBody = {
                        model: 'llama-3.3-70b-versatile',
                        messages: currentMessagesForAI,
                        tools: TOOLS,
                        tool_choice: "auto"
                    };

                    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                        method: 'POST',
                        headers: {
                            Authorization: `Bearer ${process.env.EXPO_PUBLIC_GROQ_API_KEY}`,
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify(reqBody),
                    });

                    if (!res.ok) {
                        const errStatus = res.status;
                        const errText = await res.text();
                        console.error('Groq API Error:', errStatus, errText);
                        throw new Error(`Groq API failed with status ${errStatus}`);
                    }

                    const resData = await res.json();
                    const message = resData.choices?.[0]?.message;

                    if (!message) {
                        throw new Error("No message received from Groq");
                    }

                    if (message.tool_calls && message.tool_calls.length > 0) {
                        currentMessagesForAI.push(message);

                        for (const toolCall of message.tool_calls) {
                            let toolResult = '';
                            try {
                                const args = JSON.parse(toolCall.function.arguments || '{}');
                                const fnName = toolCall.function.name;

                                if (fnName === 'create_event' && userId) {
                                    const docRef = await addDoc(collection(db, 'eventos_calendario'), {
                                        user_id: userId,
                                        titulo: args.titulo,
                                        fecha_inicio: args.fecha_inicio,
                                        hora_inicio: args.hora_inicio,
                                        duracion_min: args.duracion_min || 60,
                                        tipo: 'evento',
                                        fuente: 'ia_asistente',
                                        color: '#6C5CE7',
                                        created_at: serverTimestamp(),
                                    });
                                    toolResult = JSON.stringify({ success: true, event_id: docRef.id, message: "Evento guardado exitosamente en el calendario." });
                                } else if (fnName === 'check_calendar' && userId) {
                                    const qArgs: any[] = [
                                        collection(db, 'eventos_calendario'),
                                        where('user_id', '==', userId),
                                        where('fecha_inicio', '>=', args.fecha_inicio)
                                    ];
                                    if (args.fecha_fin) {
                                        qArgs.push(where('fecha_inicio', '<=', args.fecha_fin));
                                    }
                                    const q = query.apply(null, qArgs as any);
                                    const snap = await getDocs(q);
                                    const dbEvents = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
                                    const simpleEvents = dbEvents.map((e: any) => ({
                                        id: e.id,
                                        titulo: e.titulo,
                                        fecha_inicio: e.fecha_inicio,
                                        hora_inicio: e.hora_inicio || '',
                                        tipo: e.tipo || 'evento'
                                    }));
                                    toolResult = JSON.stringify(simpleEvents);
                                } else if (fnName === 'update_event' && userId) {
                                    const updateData: any = { updated_at: serverTimestamp() };
                                    if (args.nuevo_titulo) updateData.titulo = args.nuevo_titulo;
                                    if (args.nueva_fecha) updateData.fecha_inicio = args.nueva_fecha;
                                    if (args.nueva_hora) updateData.hora_inicio = args.nueva_hora;

                                    await updateDoc(doc(db, 'eventos_calendario', args.event_id), updateData);
                                    toolResult = JSON.stringify({ success: true, message: "Evento actualizado exitosamente." });
                                } else {
                                    toolResult = JSON.stringify({ error: "Contexto u operación no válida" });
                                }
                            } catch (toolErr: any) {
                                console.error("Tool execution error:", toolErr);
                                toolResult = JSON.stringify({ error: toolErr.message });
                            }

                            // Groq requires returning the tool output
                            currentMessagesForAI.push({
                                role: 'tool',
                                tool_call_id: toolCall.id,
                                name: toolCall.function.name,
                                content: toolResult
                            });
                        }
                    } else {
                        // AI provided the final answer
                        finalAiContent = message.content?.trim() || 'Hecho.';
                        keepCalling = false;
                    }
                }

                if (!finalAiContent) {
                    finalAiContent = "Lo siento, hubo un problema procesando tu solicitud.";
                }

                const aiMsg: ChatMessage = {
                    id: (Date.now() + 1).toString(),
                    role: 'assistant',
                    content: finalAiContent,
                    timestamp: new Date(),
                };

                setMessages((prev) => [...prev, aiMsg]);

                // Save interaction for AI memory
                if (userId) {
                    addDoc(collection(db, 'users', userId, 'interacciones'), {
                        tipo: 'chat_ia_herramientas',
                        input_usuario: text.trim(),
                        respuesta_ia: finalAiContent,
                        created_at: serverTimestamp(),
                    }).catch(() => { });
                }
            } catch (error: any) {
                console.error('AI Chat error:', error);
                const errMsg: ChatMessage = {
                    id: (Date.now() + 1).toString(),
                    role: 'assistant',
                    content: '⚠️ No pude conectar con la IA en este momento. Verifica tu conexión e intenta de nuevo.',
                    timestamp: new Date(),
                };
                setMessages((prev) => [...prev, errMsg]);
            } finally {
                setIsLoading(false);
                setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 200);
            }
        },
        [isLoading, messages, gatherContext]
    );

    const startRecording = async () => {
        try {
            if (recording) {
                try { await recording.stopAndUnloadAsync(); } catch (e) { }
                setRecording(null);
                setIsRecording(false);
            }
            const permission = await Audio.requestPermissionsAsync();
            if (permission.status !== 'granted') return;
            await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
            const { recording: newRecording } = await Audio.Recording.createAsync({
                isMeteringEnabled: true,
                android: {
                    extension: '.m4a',
                    outputFormat: Audio.AndroidOutputFormat.MPEG_4,
                    audioEncoder: Audio.AndroidAudioEncoder.AAC,
                    sampleRate: 16000,
                    numberOfChannels: 1,
                    bitRate: 48000,
                },
                ios: {
                    extension: '.m4a',
                    outputFormat: Audio.IOSOutputFormat.MPEG4AAC,
                    audioQuality: Audio.IOSAudioQuality.MIN,
                    sampleRate: 16000,
                    numberOfChannels: 1,
                    bitRate: 48000,
                    linearPCMBitDepth: 16,
                    linearPCMIsBigEndian: false,
                    linearPCMIsFloat: false,
                },
                web: { mimeType: 'audio/webm', bitsPerSecond: 48000 },
            });
            setRecording(newRecording);
            setIsRecording(true);

            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.15, duration: 600, useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true })
                ])
            ).start();
        } catch (e) {
            console.error('Error starting voice recording:', e);
        }
    };

    const stopRecording = async () => {
        if (!recording) return;
        try {
            setIsRecording(false);
            pulseAnim.stopAnimation();
            pulseAnim.setValue(1);

            try { await recording.stopAndUnloadAsync(); } catch (err) { }
            const uri = recording.getURI();
            setRecording(null);

            if (!uri) return;

            setIsLoading(true);
            const formData = new FormData();
            formData.append('model', 'whisper-large-v3-turbo');

            const fileExt = uri.endsWith('.m4a') ? 'm4a' : 'webm';
            const mimeType = fileExt === 'm4a' ? 'audio/m4a' : 'audio/webm';

            formData.append('file', {
                uri,
                type: mimeType,
                name: `audio.${fileExt}`,
            } as any);

            // Transcribe using Groq
            const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${process.env.EXPO_PUBLIC_GROQ_API_KEY}`,
                },
                body: formData,
            });

            const data = await res.json();
            setIsLoading(false);

            if (data.text) {
                // Instantly send it as user message!
                sendMessage(data.text);
            } else {
                console.error("Transcription error response:", data);
            }
        } catch (e) {
            setIsLoading(false);
            console.error('Failed to transcribe voice instruction', e);
        }
    };

    const renderMessage = (msg: ChatMessage) => {
        const isUser = msg.role === 'user';
        return (
            <Animated.View
                key={msg.id}
                style={[
                    styles.messageBubble,
                    isUser ? styles.userBubble : styles.aiBubble,
                    { opacity: fadeAnim },
                ]}
            >
                {!isUser && <Text style={styles.aiAvatar}>🤖</Text>}
                <View style={[styles.messageContent, isUser ? styles.userContent : styles.aiContent]}>
                    <Text style={[styles.messageText, isUser && styles.userMessageText]}>{msg.content}</Text>
                    <Text style={styles.messageTime}>
                        {msg.timestamp.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                </View>
            </Animated.View>
        );
    };

    return (
        <SafeAreaView style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <View>
                    <Text style={styles.headerTitle}>🤖 Asistente</Text>
                    <Text style={styles.headerSubtitle}>J.A.R.V.I.S. • AI Personal</Text>
                </View>
                <View style={styles.statusDot} />
            </View>

            <KeyboardAvoidingView
                style={{ flex: 1 }}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={90}
            >
                {/* Messages */}
                <ScrollView
                    ref={scrollRef}
                    style={styles.messagesContainer}
                    contentContainerStyle={styles.messagesContent}
                    showsVerticalScrollIndicator={false}
                    onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
                >
                    {messages.map(renderMessage)}

                    {isLoading && (
                        <View style={[styles.messageBubble, styles.aiBubble]}>
                            <Text style={styles.aiAvatar}>🤖</Text>
                            <View style={[styles.messageContent, styles.aiContent]}>
                                <View style={styles.typingIndicator}>
                                    <ActivityIndicator size="small" color={Colors.primaryLight} />
                                    <Text style={styles.typingText}>Analizando...</Text>
                                </View>
                            </View>
                        </View>
                    )}
                </ScrollView>

                {/* Quick Actions */}
                {messages.length <= 1 && (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.quickActionsScroll}
                        contentContainerStyle={styles.quickActionsContent}
                    >
                        {QUICK_ACTIONS.map((action, i) => (
                            <TouchableOpacity
                                key={i}
                                style={styles.quickActionChip}
                                onPress={() => sendMessage(action.prompt)}
                            >
                                <Text style={styles.quickActionText}>{action.label}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                )}

                {/* Input */}
                <View style={styles.inputContainer}>
                    <TextInput
                        style={styles.input}
                        placeholder="Pregúntale algo a J.A.R.V.I.S..."
                        placeholderTextColor={Colors.textMuted}
                        value={inputText}
                        onChangeText={setInputText}
                        multiline
                        maxLength={500}
                        returnKeyType="send"
                        onSubmitEditing={() => sendMessage(inputText)}
                        editable={!isLoading && !isRecording}
                    />
                    <TouchableOpacity
                        style={[styles.micButton, isRecording && styles.micButtonRecording]}
                        onPressIn={startRecording}
                        onPressOut={stopRecording}
                        disabled={isLoading}
                    >
                        <Animated.Text style={[styles.micIcon, isRecording && { transform: [{ scale: pulseAnim }] }]}>
                            {isRecording ? '🎙️' : '🎤'}
                        </Animated.Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.sendButton, (!inputText.trim() || isLoading) && styles.sendButtonDisabled]}
                        onPress={() => sendMessage(inputText)}
                        disabled={!inputText.trim() || isLoading}
                    >
                        <Text style={styles.sendIcon}>{isLoading ? '⏳' : '➤'}</Text>
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: Colors.border,
    },
    headerTitle: {
        fontSize: FontSize.xxl,
        fontWeight: '800',
        color: Colors.textPrimary,
    },
    headerSubtitle: {
        fontSize: FontSize.xs,
        color: Colors.primaryLight,
        fontWeight: '500',
        marginTop: 2,
    },
    statusDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: Colors.success,
    },
    // Messages
    messagesContainer: {
        flex: 1,
    },
    messagesContent: {
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.lg,
    },
    messageBubble: {
        flexDirection: 'row',
        marginBottom: Spacing.md,
        alignItems: 'flex-start',
    },
    userBubble: {
        justifyContent: 'flex-end',
    },
    aiBubble: {
        justifyContent: 'flex-start',
    },
    aiAvatar: {
        fontSize: 24,
        marginRight: Spacing.sm,
        marginTop: 4,
    },
    messageContent: {
        maxWidth: '80%',
        borderRadius: BorderRadius.xl,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.md,
    },
    userContent: {
        backgroundColor: Colors.primary,
        borderBottomRightRadius: 4,
        marginLeft: 'auto',
    },
    aiContent: {
        backgroundColor: Colors.surface,
        borderBottomLeftRadius: 4,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    messageText: {
        fontSize: FontSize.md,
        color: Colors.textPrimary,
        lineHeight: 20,
    },
    userMessageText: {
        color: '#FFFFFF',
    },
    messageTime: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        marginTop: Spacing.xs,
        textAlign: 'right',
    },
    // Typing
    typingIndicator: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingVertical: 4,
    },
    typingText: {
        fontSize: FontSize.sm,
        color: Colors.primaryLight,
        fontStyle: 'italic',
    },
    // Quick Actions
    quickActionsScroll: {
        maxHeight: 48,
        borderTopWidth: 1,
        borderTopColor: Colors.border,
    },
    quickActionsContent: {
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm,
        gap: Spacing.sm,
    },
    quickActionChip: {
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        borderColor: Colors.border,
        marginRight: Spacing.sm,
    },
    quickActionText: {
        fontSize: FontSize.sm,
        color: Colors.textPrimary,
        fontWeight: '500',
    },
    // Input
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm,
        borderTopWidth: 1,
        borderTopColor: Colors.border,
        backgroundColor: Colors.background,
        gap: Spacing.sm,
    },
    input: {
        flex: 1,
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        fontSize: FontSize.md,
        color: Colors.textPrimary,
        maxHeight: 100,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    micButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: Colors.primary,
    },
    micButtonRecording: {
        backgroundColor: Colors.danger,
        borderColor: Colors.danger,
    },
    micIcon: {
        fontSize: 18,
    },
    sendButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: Colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sendButtonDisabled: {
        backgroundColor: Colors.surfaceLight,
    },
    sendIcon: {
        fontSize: 18,
        color: Colors.textPrimary,
    },
});
