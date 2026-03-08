import React, { useState, useEffect, useMemo, useRef, createElement } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Pressable,
    ActivityIndicator,
    Modal,
    TextInput,
    KeyboardAvoidingView,
    Platform,
    Alert,
    Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomDateTimePicker } from '@/components/CustomDateTimePicker';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { db, auth, storage } from '@/config/firebase';
import { Audio } from 'expo-av';
import { ref, uploadBytesResumable } from 'firebase/storage';
import {
    collection,
    query,
    where,
    onSnapshot,
    orderBy,
    Timestamp,
    addDoc,
    serverTimestamp,
    doc,
    updateDoc,
    deleteDoc,
} from 'firebase/firestore';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const VIEW_OPTIONS = ['Día', '3D', 'Sem', 'Mes'];

// ────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────

function getMondayOfWeek(d: Date): Date {
    const copy = new Date(d);
    const day = copy.getDay(); // 0=Sun
    const diff = day === 0 ? 6 : day - 1;
    copy.setDate(copy.getDate() - diff);
    copy.setHours(0, 0, 0, 0);
    return copy;
}

function isSameDay(a: Date, b: Date) {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

function getLocalYYYYMMDD(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTimestamp(ts: any, timeStr?: string): Date | null {
    if (!ts) return null;
    let d: Date | null = null;
    if (ts.toDate) d = ts.toDate(); // Firestore Timestamp
    else if (typeof ts === 'string') {
        if (ts.length === 10 && ts.includes('-')) {
            const [y, m, day] = ts.split('-');
            d = new Date(Number(y), Number(m) - 1, Number(day));
        } else {
            d = new Date(ts);
        }
    }

    if (d && timeStr && typeof timeStr === 'string' && timeStr.includes(':')) {
        const [h, min] = timeStr.split(':');
        d.setHours(Number(h), Number(min), 0, 0);
    }
    return d;
}

function formatHour(date: Date): string {
    return date.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    });
}

function getDurationLabel(start: Date, end: Date | null): string {
    if (!end) return '';
    const diffMs = end.getTime() - start.getTime();
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 60) return `${diffMin} min`;
    const hours = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function dateKey(d: Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const EVENT_COLORS: Record<string, string> = {
    reunion: Colors.info,
    personal: Colors.textMuted,
    tarea: Colors.importanceHigh,
    ia_voz: '#6C5CE7',
    default: Colors.secondary,
};

// ────────────────────────────────────────────────────────
// EventCard component
// ────────────────────────────────────────────────────────

interface CalEvent {
    id: string;
    titulo: string;
    fecha_inicio: Date;
    fecha_fin: Date | null;
    tipo: string;
    color: string;
    fuente?: string;
}

interface EventCardProps {
    event: CalEvent;
    onPress?: () => void;
}

function EventCard({ event, onPress }: EventCardProps) {
    const hora = formatHour(event.fecha_inicio);
    const duracion = event.fecha_fin ? getDurationLabel(event.fecha_inicio, event.fecha_fin) : '';
    const isMuted = event.tipo === 'personal';
    const isAI = event.fuente === 'ia_voz';
    const color = event.color || EVENT_COLORS[event.tipo] || EVENT_COLORS.default;

    return (
        <Pressable
            style={({ pressed }) => [
                styles.eventCard,
                isMuted && styles.eventCardMuted,
                pressed && styles.eventCardPressed,
            ]}
            onPress={onPress}
        >
            <View style={[styles.eventBorder, { backgroundColor: color }]} />
            <View style={styles.eventTimeCol}>
                <Text style={styles.eventTime}>{hora}</Text>
            </View>
            <View style={styles.eventContent}>
                <View style={styles.eventTitleRow}>
                    <Text
                        style={[
                            styles.eventTitle,
                            isMuted && styles.eventTitleMuted,
                        ]}
                        numberOfLines={1}
                    >
                        {event.titulo}
                    </Text>
                    {isAI && <Text style={styles.aiSparkle}>✨</Text>}
                </View>
                <View style={styles.eventMeta}>
                    {duracion ? (
                        <View style={styles.durationBadge}>
                            <Text style={styles.durationText}>{duracion}</Text>
                        </View>
                    ) : null}
                    {event.tipo === 'reunion' && (
                        <Text style={styles.eventType}>📹 Reunión</Text>
                    )}
                    {isAI && (
                        <Text style={[styles.eventType, { color: Colors.primaryLight }]}>
                            🧠 IA Programado
                        </Text>
                    )}
                </View>
            </View>
        </Pressable>
    );
}

// ────────────────────────────────────────────────────────
// Main screen
// ────────────────────────────────────────────────────────

export default function CalendarioScreen() {
    const [activeView, setActiveView] = useState('Sem');
    const [selectedDate, setSelectedDate] = useState(new Date());
    const [weekOffset, setWeekOffset] = useState(0);
    const [events, setEvents] = useState<CalEvent[]>([]);
    const [loading, setLoading] = useState(true);

    const [isRecording, setIsRecording] = useState(false);
    const [recording, setRecording] = useState<Audio.Recording | null>(null);
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const scaleTextFabAnim = useRef(new Animated.Value(1)).current;

    const [showAddModal, setShowAddModal] = useState(false);
    const [newTaskTitle, setNewTaskTitle] = useState('');
    const [newTaskImportance, setNewTaskImportance] = useState('media');
    const [newTaskDate, setNewTaskDate] = useState('');
    const [newTaskTime, setNewTaskTime] = useState('');
    const [newTaskType, setNewTaskType] = useState<'tarea' | 'evento'>('evento');
    const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
    const [editingEventId, setEditingEventId] = useState<string | null>(null);

    const [showDatePicker, setShowDatePicker] = useState(false);
    const [showTimePicker, setShowTimePicker] = useState(false);

    const animateFabIn = () => {
        Animated.spring(scaleTextFabAnim, {
            toValue: 0.9,
            useNativeDriver: true,
        }).start();
    };

    const animateFabOut = () => {
        Animated.spring(scaleTextFabAnim, {
            toValue: 1,
            friction: 5,
            tension: 40,
            useNativeDriver: true,
        }).start();
    };

    const parseInputForSuggestions = (text: string) => {
        const lower = text.toLowerCase();
        const today = new Date();

        const days: Record<string, number> = {
            'domingo': 0, 'lunes': 1, 'martes': 2, 'miércoles': 3, 'miercoles': 3,
            'jueves': 4, 'viernes': 5, 'sábado': 6, 'sabado': 6
        };
        const months: Record<string, number> = {
            'enero': 0, 'febrero': 1, 'marzo': 2, 'abril': 3, 'mayo': 4, 'junio': 5,
            'julio': 6, 'agosto': 7, 'septiembre': 8, 'octubre': 9, 'noviembre': 10, 'diciembre': 11
        };
        const eventWords = ['junta', 'reunión', 'reunion', 'cita', 'llamada', 'comida', 'cena', 'evento', 'meeting', 'fiesta', 'entrevista'];
        const isEvent = eventWords.some(w => lower.includes(w));

        // Extract date
        let detectedDate = '';
        if (lower.includes('hoy')) {
            detectedDate = getLocalYYYYMMDD(today);
        } else if (lower.includes('pasado mañana') || lower.includes('pasado manana')) {
            const target = new Date(today); target.setDate(target.getDate() + 2);
            detectedDate = getLocalYYYYMMDD(target);
        } else if (lower.includes('mañana') || lower.includes('manana')) {
            const target = new Date(today); target.setDate(target.getDate() + 1);
            detectedDate = getLocalYYYYMMDD(target);
        } else {
            for (const [name, dayNum] of Object.entries(days)) {
                if (lower.includes(name)) {
                    const curr = today.getDay();
                    let diff = dayNum - curr;
                    if (diff <= 0) diff += 7;
                    if (lower.includes('próximo') || lower.includes('proximo')) {
                        diff += 7;
                    }
                    const target = new Date(today); target.setDate(today.getDate() + diff);
                    detectedDate = getLocalYYYYMMDD(target);
                    break;
                }
            }

            // Explicit dates: "15 de abril", "20 abril"
            const dateMatch = lower.match(/(?:el\s+)?(\d{1,2})\s*(?:de)?\s*([a-z]+)/);
            if (!detectedDate && dateMatch) {
                const dNum = parseInt(dateMatch[1]);
                const mName = dateMatch[2];
                if (months[mName] !== undefined && dNum >= 1 && dNum <= 31) {
                    const target = new Date(today.getFullYear(), months[mName], dNum);
                    if (target < today && (today.getTime() - target.getTime() > 1000 * 60 * 60 * 24 * 30)) {
                        target.setFullYear(today.getFullYear() + 1);
                    }
                    detectedDate = getLocalYYYYMMDD(target);
                }
            }

            // Explicit format: 15/04/2026 or 15/04
            const simpleDate = lower.match(/(?<!\d)(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?(?!\d)/);
            if (!detectedDate && simpleDate) {
                const dNum = parseInt(simpleDate[1]);
                const mNum = parseInt(simpleDate[2]) - 1;
                const yStr = simpleDate[3];
                let yNum = today.getFullYear();
                if (yStr) {
                    yNum = yStr.length === 2 ? 2000 + parseInt(yStr) : parseInt(yStr);
                }
                if (mNum >= 0 && mNum <= 11 && dNum >= 1 && dNum <= 31) {
                    const target = new Date(yNum, mNum, dNum);
                    detectedDate = getLocalYYYYMMDD(target);
                }
            }
        }

        // Extract time
        let detectedTime = '';

        // Phrases: "a las 5 de la tarde", "a las 8", "15:00 hrs"
        const timePhraseMatch = lower.match(/(?:a las|a la)\s+(\d{1,2})(?:\s*y\s*(\d{1,2})|:\s*(\d{2}))?\s*(de la mañana|de la tarde|de la noche|am|pm)?/);
        if (timePhraseMatch) {
            let h = parseInt(timePhraseMatch[1]);
            let mMatch = timePhraseMatch[2] || timePhraseMatch[3];
            let m = mMatch ? parseInt(mMatch) : 0;
            let modifier = timePhraseMatch[4] || '';

            if (modifier.includes('tarde') || modifier.includes('noche') || modifier === 'pm') {
                if (h < 12) h += 12;
            } else if (modifier.includes('mañana') || modifier === 'am') {
                if (h === 12) h = 0;
            } else {
                // Fallback if no am/pm specified
                if (h >= 1 && h <= 7) h += 12; // E.g., "a las 3" usually means 3 pm
            }
            detectedTime = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
        } else if (lower.includes('mediodía') || lower.includes('mediodia')) {
            detectedTime = '12:00';
        } else if (lower.includes('medianoche')) {
            detectedTime = '00:00';
        } else {
            // Fallback robust regex: 15:30, 2:45pm, 8 am. Requires either a colon or an am/pm.
            const genericTime = lower.match(/(?<!\d)(\d{1,2})(?::(\d{2}))?\s*(am|pm|hrs|horas)(?!\d)/);
            const strictColon = lower.match(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/);

            if (genericTime) {
                let h = parseInt(genericTime[1]);
                const m = genericTime[2] ? parseInt(genericTime[2]) : 0;
                const mod = genericTime[3];
                if ((mod === 'pm' || mod === 'hrs' || mod === 'horas') && h < 12) h += 12;
                if (mod === 'am' && h === 12) h = 0;
                detectedTime = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
            } else if (strictColon) {
                let h = parseInt(strictColon[1]);
                let m = parseInt(strictColon[2]);
                detectedTime = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
            }
        }

        if (isEvent || detectedDate || detectedTime) {
            if (isEvent && newTaskType !== 'evento') setNewTaskType('evento');
            if (detectedDate) setNewTaskDate(detectedDate);
            if (detectedTime) setNewTaskTime(detectedTime);

            const parts = [];
            if (isEvent) parts.push('📅 Evento detectado');
            if (detectedDate) parts.push(`fecha: ${detectedDate}`);
            if (detectedTime) parts.push(`hora: ${detectedTime}`);
            setAiSuggestion(parts.join(' · '));
        } else {
            setAiSuggestion(null);
        }
    };

    const handleTitleChange = (text: string) => {
        setNewTaskTitle(text);
        if (text.length > 5) {
            parseInputForSuggestions(text);
        } else {
            setAiSuggestion(null);
        }
    };

    const startRecording = async () => {
        try {
            if (recording) {
                try {
                    await recording.stopAndUnloadAsync();
                } catch (e) { }
                setRecording(null);
                setIsRecording(false);
            }
            const permission = await Audio.requestPermissionsAsync();
            if (permission.status !== 'granted') {
                Alert.alert('Permiso Denegado', 'Se requiere acceso al micrófono para comandos de voz.');
                return;
            }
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
            } as any);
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

            try {
                await recording.stopAndUnloadAsync();
            } catch (err) {
                console.warn('Recording may already be unloaded', err);
            }
            const uri = recording.getURI();
            setRecording(null);

            if (!uri || !auth.currentUser) return;

            const userId = auth.currentUser.uid;
            const voiceId = Date.now().toString();
            const fileExt = uri.endsWith('.m4a') ? 'm4a' : 'webm';
            const fileRef = ref(storage, `quick_voice/${userId}/${voiceId}/audio.${fileExt}`);

            const response = await fetch(uri);
            const blob = await response.blob();

            const uploadTask = uploadBytesResumable(fileRef, blob, {
                customMetadata: { localTime: new Date().toISOString() }
            });
            uploadTask.on('state_changed',
                () => { },
                (err) => console.error('Upload voice error:', err),
                () => console.log('Voice instruction uploaded from Calendar', uri)
            );

        } catch (e) {
            console.error('Failed to stop/upload voice instruction', e);
        }
    };



    const resetModal = () => {
        setNewTaskTitle('');
        setNewTaskImportance('media');
        setNewTaskDate('');
        setNewTaskTime('');
        setNewTaskType('evento');
        setAiSuggestion(null);
        setEditingEventId(null);
        setShowDatePicker(false);
        setShowTimePicker(false);
        setShowAddModal(false);
    };

    const openEditModal = (evt: CalEvent) => {
        setNewTaskTitle(evt.titulo);
        setNewTaskType(evt.tipo === 'tarea' ? 'tarea' : 'evento');

        if (evt.fecha_inicio) {
            const y = evt.fecha_inicio.getFullYear();
            const m = (evt.fecha_inicio.getMonth() + 1).toString().padStart(2, '0');
            const d = evt.fecha_inicio.getDate().toString().padStart(2, '0');
            setNewTaskDate(`${y}-${m}-${d}`);

            const hh = evt.fecha_inicio.getHours().toString().padStart(2, '0');
            const mm = evt.fecha_inicio.getMinutes().toString().padStart(2, '0');
            setNewTaskTime(`${hh}:${mm}`);
        }

        setEditingEventId(evt.id);
        setShowAddModal(true);
    };

    const handleDateChange = (val: string) => {
        setShowDatePicker(false);
        setNewTaskDate(val);
    };

    const handleTimeChange = (val: string) => {
        setShowTimePicker(false);
        setNewTaskTime(val);
    };

    const addTaskByText = async () => {
        if (!newTaskTitle.trim() || !auth.currentUser) return;
        try {
            const userId = auth.currentUser.uid;
            let finalType = newTaskType;
            let finalDate = newTaskDate;
            let finalTime = newTaskTime;

            const low = newTaskTitle.toLowerCase();
            if (low.includes('junta') || low.includes('reunión')) finalType = 'evento';
            if (!finalDate && low.includes('hoy')) finalDate = getLocalYYYYMMDD();

            const baseData = {
                user_id: userId,
                titulo: newTaskTitle.trim(),
                importancia: newTaskImportance,
                origen: 'manual',
                created_at: serverTimestamp(),
            };

            if (finalType === 'evento') {
                if (editingEventId) {
                    await updateDoc(doc(db, 'eventos_calendario', editingEventId), {
                        titulo: newTaskTitle.trim(),
                        importancia: newTaskImportance,
                        fecha_inicio: finalDate || getLocalYYYYMMDD(),
                        hora_inicio: finalTime || '09:00',
                    });
                } else {
                    await addDoc(collection(db, 'eventos_calendario'), {
                        ...baseData,
                        fecha_inicio: finalDate || getLocalYYYYMMDD(),
                        hora_inicio: finalTime || '09:00',
                        duracion_min: 60,
                        tipo: 'evento',
                        recordatorio: true,
                    });
                }
            } else {
                if (editingEventId) {
                    await updateDoc(doc(db, 'tareas', editingEventId), {
                        titulo: newTaskTitle.trim(),
                        importancia: newTaskImportance,
                        fecha_limite: finalDate || null,
                        hora_limite: finalTime || null,
                    });
                } else {
                    await addDoc(collection(db, 'tareas'), {
                        ...baseData,
                        descripcion: '',
                        estado: 'pendiente',
                        completada: false,
                        fecha_limite: finalDate || null,
                        hora_limite: finalTime || null,
                    });
                }
            }

            try {
                await addDoc(collection(db, 'users', userId, 'interacciones'), {
                    tipo: 'texto',
                    input_usuario: newTaskTitle.trim(),
                    accion_ia: editingEventId ? `Editó ${finalType}: "${newTaskTitle.trim()}"` : `Creó ${finalType}: "${newTaskTitle.trim()}"`,
                    resultado: 'completado',
                    created_at: serverTimestamp(),
                });
            } catch (interErr) {
                console.warn('Could not save interaction (non-critical):', interErr);
            }

            resetModal();
        } catch (e) {
            console.error('Error adding/editing event:', e);
            Alert.alert('Error', 'No se pudo guardar. Inténtalo de nuevo.');
        }
    };

    const deleteActiveEvent = async () => {
        if (!editingEventId) return;
        try {
            const colName = newTaskType === 'evento' ? 'eventos_calendario' : 'tareas';
            await deleteDoc(doc(db, colName, editingEventId));
            resetModal();
        } catch (e) {
            Alert.alert('Error', 'No se pudo borrar el evento.');
        }
    };

    const today = useMemo(() => {
        const t = new Date();
        t.setHours(0, 0, 0, 0);
        return t;
    }, []);

    // ── Navigation logic ──
    const displayDates = useMemo(() => {
        let length = 7;
        let start = new Date(today);

        if (activeView === 'Mes') {
            length = 42;
            const targetMonthDate = new Date(today);
            targetMonthDate.setMonth(targetMonthDate.getMonth() + weekOffset);
            const firstDayOfMonth = new Date(targetMonthDate.getFullYear(), targetMonthDate.getMonth(), 1);
            start = getMondayOfWeek(firstDayOfMonth);
        } else if (activeView === 'Sem') {
            start.setDate(start.getDate() + weekOffset * 7);
            start = getMondayOfWeek(start);
        } else if (activeView === '3D') {
            length = 3;
            start.setDate(start.getDate() + weekOffset * 3);
        } else if (activeView === 'Día') {
            length = 1;
            start.setDate(start.getDate() + weekOffset);
        }

        return Array.from({ length }, (_, i) => {
            const date = new Date(start);
            date.setDate(start.getDate() + i);
            let refMonth = date.getMonth();
            if (activeView === 'Mes') {
                const targetMonthDate = new Date(today);
                targetMonthDate.setMonth(targetMonthDate.getMonth() + weekOffset);
                refMonth = targetMonthDate.getMonth();
            }
            return {
                day: DAYS[date.getDay() === 0 ? 6 : date.getDay() - 1], // Map Sunday to 6, others to day - 1
                date: date.getDate(),
                isToday: isSameDay(date, today),
                isSelected: isSameDay(date, selectedDate),
                isCurrentMonth: date.getMonth() === refMonth,
                fullDate: new Date(date),
            };
        });
    }, [today, selectedDate, activeView, weekOffset]);

    // ── Displayed month / year ──
    const monthName = useMemo(() => {
        if (displayDates.length === 0) return '';
        const midDate = activeView === 'Día' ? displayDates[0].fullDate
            : activeView === '3D' ? displayDates[1].fullDate
                : activeView === 'Sem' ? displayDates[3].fullDate
                    : displayDates[15].fullDate;

        return midDate.toLocaleDateString('es-MX', {
            month: 'long',
            year: 'numeric',
        });
    }, [displayDates, activeView]);

    // ── Firestore subscription ──
    useEffect(() => {
        const user = auth.currentUser;
        if (!user) {
            setLoading(false);
            return;
        }

        // Listen to all events for the user (we filter client-side per day for simplicity)
        const q = query(
            collection(db, 'eventos_calendario'),
            where('user_id', '==', user.uid),
            orderBy('fecha_inicio', 'asc')
        );

        const unsub = onSnapshot(
            q,
            (snap) => {
                const docs: CalEvent[] = snap.docs
                    .map((d) => {
                        const data = d.data();
                        const start = formatTimestamp(data.fecha_inicio, data.hora_inicio);
                        if (!start) return null;
                        return {
                            id: d.id,
                            titulo: data.titulo || 'Sin título',
                            fecha_inicio: start,
                            fecha_fin: formatTimestamp(data.fecha_fin),
                            tipo: data.tipo || 'default',
                            color: data.color || EVENT_COLORS[data.tipo] || EVENT_COLORS.default,
                            fuente: data.fuente,
                        };
                    })
                    .filter(Boolean) as CalEvent[];
                setEvents(docs);
                setLoading(false);
            },
            (error) => {
                console.error('Error fetching calendar events:', error);
                setLoading(false); // Stop spinning on error
            }
        );

        return unsub;
    }, []);

    // ── Events for the selected day ──
    const dayEvents = useMemo(() => {
        return events.filter((e) => isSameDay(e.fecha_inicio, selectedDate));
    }, [events, selectedDate]);

    // ── Event-dot indicator per day ──
    const eventDots = useMemo(() => {
        const map = new Set<string>();
        events.forEach((e) => map.add(dateKey(e.fecha_inicio)));
        return map;
    }, [events]);

    // ── Navigation ──
    const goToPrevWeek = () => {
        setWeekOffset((prev) => prev - 1);
    };
    const goToNextWeek = () => {
        setWeekOffset((prev) => prev + 1);
    };
    const goToToday = () => {
        setWeekOffset(0);
        setSelectedDate(new Date());
    };

    return (
        <SafeAreaView style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Calendario</Text>
                <View style={styles.viewToggle}>
                    {VIEW_OPTIONS.map((option) => (
                        <TouchableOpacity
                            key={option}
                            style={[
                                styles.viewOption,
                                activeView === option && styles.viewOptionActive,
                            ]}
                            onPress={() => {
                                setActiveView(option);
                                setWeekOffset(0);
                            }}
                        >
                            <Text
                                style={[
                                    styles.viewOptionText,
                                    activeView === option && styles.viewOptionTextActive,
                                ]}
                            >
                                {option}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            {/* Month label + arrows */}
            <View style={styles.monthRow}>
                <TouchableOpacity onPress={goToPrevWeek} style={styles.arrowBtn}>
                    <Text style={styles.arrowText}>‹</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={goToToday}>
                    <Text style={styles.monthLabel}>
                        {monthName.charAt(0).toUpperCase() + monthName.slice(1)}
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={goToNextWeek} style={styles.arrowBtn}>
                    <Text style={styles.arrowText}>›</Text>
                </TouchableOpacity>
            </View>

            {/* Week strip */}
            <View style={[styles.weekStrip, activeView === 'Mes' && { flexWrap: 'wrap', justifyContent: 'flex-start', paddingBottom: Spacing.xs }]}>
                {activeView === 'Mes' && DAYS.map((dayLabel, idx) => (
                    <View key={`header-${idx}`} style={{ width: '14.28%', alignItems: 'center', marginBottom: Spacing.sm }}>
                        <Text style={styles.dayName}>{dayLabel}</Text>
                    </View>
                ))}
                {displayDates.map((d, i) => {
                    const hasEvents = eventDots.has(dateKey(d.fullDate));
                    return (
                        <TouchableOpacity
                            key={i}
                            style={[
                                styles.dayColumn,
                                activeView === 'Mes' && { width: '14.28%', marginBottom: Spacing.xs, opacity: d.isCurrentMonth ? 1 : 0.2 },
                                activeView === '3D' && { width: '33.33%' },
                                activeView === 'Día' && { width: '100%' },
                            ]}
                            onPress={() => setSelectedDate(d.fullDate)}
                        >
                            {activeView !== 'Mes' && (
                                <Text
                                    style={[
                                        styles.dayName,
                                        d.isToday && styles.dayNameToday,
                                        d.isSelected && styles.dayNameSelected,
                                    ]}
                                >
                                    {d.day}
                                </Text>
                            )}
                            <View
                                style={[
                                    styles.dayCircle,
                                    d.isToday && !d.isSelected && styles.dayCircleToday,
                                    d.isSelected && styles.dayCircleSelected,
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.dayNumber,
                                        d.isToday && styles.dayNumberToday,
                                        d.isSelected && styles.dayNumberSelected,
                                    ]}
                                >
                                    {d.date}
                                </Text>
                            </View>
                            {/* Event dot */}
                            <View style={styles.dotContainer}>
                                {hasEvents && <View style={styles.eventDot} />}
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Events list */}
            <ScrollView
                style={styles.scrollView}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                <Text style={styles.eventsHeader}>
                    {isSameDay(selectedDate, today)
                        ? 'Agenda de hoy'
                        : `Agenda del ${selectedDate.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' })}`}
                </Text>

                {loading ? (
                    <ActivityIndicator color={Colors.primary} size="large" style={{ marginTop: 40 }} />
                ) : dayEvents.length === 0 ? (
                    <View style={styles.emptyState}>
                        <Text style={styles.emptyEmoji}>📋</Text>
                        <Text style={styles.emptyTitle}>Sin eventos</Text>
                        <Text style={styles.emptySubtitle}>
                            Mantén presionado el botón + en la pestaña Hoy para agregar eventos por voz
                        </Text>
                    </View>
                ) : (
                    dayEvents.map((evt) => <EventCard key={evt.id} event={evt} onPress={() => openEditModal(evt)} />)
                )}

                {/* Calendar integration button */}
                <TouchableOpacity style={styles.integrationButton}>
                    <Text style={styles.integrationIcon}>🔗</Text>
                    <Text style={styles.integrationText}>
                        Vincular Google Calendar / Outlook
                    </Text>
                </TouchableOpacity>
            </ScrollView>

            {/* Fab buttons */}
            <View style={styles.fabRow}>
                <TouchableOpacity
                    style={[styles.fab, styles.fabMic, isRecording && styles.fabRecording]}
                    onPressIn={startRecording}
                    onPressOut={stopRecording}
                    activeOpacity={0.7}
                >
                    <Animated.Text style={[styles.fabMicIcon, { transform: [{ scale: pulseAnim }] }]}>
                        🎙️
                    </Animated.Text>
                </TouchableOpacity>
                <Animated.View style={{ transform: [{ scale: scaleTextFabAnim }] }}>
                    <Pressable
                        style={styles.fab}
                        onPressIn={animateFabIn}
                        onPressOut={() => {
                            animateFabOut();
                            setShowAddModal(true);
                        }}
                    >
                        <Text style={styles.fabIcon}>+</Text>
                    </Pressable>
                </Animated.View>
            </View>

            {isRecording && (
                <View style={styles.recordingToast}>
                    <Text style={styles.recordingText}>Escuchando...</Text>
                </View>
            )}

            {/* Modal para Evento / Tarea */}
            <Modal
                visible={showAddModal}
                transparent
                animationType="slide"
                onRequestClose={() => setShowAddModal(false)}
            >
                <KeyboardAvoidingView
                    style={styles.modalOverlay}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <Pressable style={styles.modalOverlay} onPress={() => setShowAddModal(false)}>
                        <Pressable style={styles.modalContent} onPress={() => { }}>
                            <View style={styles.modalHandle} />

                            <View style={styles.typeToggleRow}>
                                <TouchableOpacity
                                    style={[styles.typeToggle, newTaskType === 'tarea' && styles.typeToggleActive]}
                                    onPress={() => setNewTaskType('tarea')}
                                >
                                    <Text style={[styles.typeToggleText, newTaskType === 'tarea' && styles.typeToggleTextActive]}>
                                        ✅ Tarea
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.typeToggle, newTaskType === 'evento' && styles.typeToggleActive]}
                                    onPress={() => setNewTaskType('evento')}
                                >
                                    <Text style={[styles.typeToggleText, newTaskType === 'evento' && styles.typeToggleTextActive]}>
                                        📅 Evento
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            <TextInput
                                style={styles.modalInput}
                                placeholder={newTaskType === 'evento' ? 'Ej: Junta viernes a las 10 PM' : '¿Qué necesitas hacer?'}
                                placeholderTextColor={Colors.textMuted}
                                value={newTaskTitle}
                                onChangeText={handleTitleChange}
                                autoFocus
                                returnKeyType="done"
                                onSubmitEditing={addTaskByText}
                            />

                            {aiSuggestion && (
                                <View style={styles.aiSuggestionBanner}>
                                    <Text style={styles.aiSuggestionText}>🧠 {aiSuggestion}</Text>
                                </View>
                            )}

                            <View style={styles.dateTimeRow}>
                                <View style={styles.dateTimeField}>
                                    <Text style={styles.modalLabel}>📅 Fecha</Text>
                                    <TouchableOpacity style={styles.dateTimeInput} onPress={() => setShowDatePicker(true)}>
                                        <Text style={{ color: newTaskDate ? Colors.textPrimary : Colors.textMuted }}>
                                            {newTaskDate || 'YYYY-MM-DD'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                                <View style={styles.dateTimeField}>
                                    <Text style={styles.modalLabel}>🕐 Hora</Text>
                                    <TouchableOpacity style={styles.dateTimeInput} onPress={() => setShowTimePicker(true)}>
                                        <Text style={{ color: newTaskTime ? Colors.textPrimary : Colors.textMuted }}>
                                            {newTaskTime || 'HH:MM'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            <CustomDateTimePicker
                                visible={showDatePicker}
                                mode="date"
                                currentValue={newTaskDate}
                                onConfirm={handleDateChange}
                                onCancel={() => setShowDatePicker(false)}
                            />

                            <CustomDateTimePicker
                                visible={showTimePicker}
                                mode="time"
                                currentValue={newTaskTime}
                                onConfirm={handleTimeChange}
                                onCancel={() => setShowTimePicker(false)}
                            />

                            {/* Importance selector */}
                            <Text style={styles.modalLabel}>Importancia</Text>
                            <View style={styles.importanceRow}>
                                <TouchableOpacity
                                    style={[styles.importanceChip, newTaskImportance === 'alta' && styles.importanceChipActive]}
                                    onPress={() => setNewTaskImportance('alta')}
                                >
                                    <Text style={[styles.importanceChipText, newTaskImportance === 'alta' && styles.importanceChipTextActive]}>🔴 Alta</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.importanceChip, newTaskImportance === 'media' && styles.importanceChipActive]}
                                    onPress={() => setNewTaskImportance('media')}
                                >
                                    <Text style={[styles.importanceChipText, newTaskImportance === 'media' && styles.importanceChipTextActive]}>🟡 Media</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.importanceChip, newTaskImportance === 'baja' && styles.importanceChipActive]}
                                    onPress={() => setNewTaskImportance('baja')}
                                >
                                    <Text style={[styles.importanceChipText, newTaskImportance === 'baja' && styles.importanceChipTextActive]}>🟢 Baja</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={styles.modalActions}>
                                {editingEventId && (
                                    <TouchableOpacity style={[styles.modalCancelBtn, { flex: 0.5, backgroundColor: 'rgba(255, 107, 129, 0.1)' }]} onPress={deleteActiveEvent}>
                                        <Text style={[styles.modalCancelText, { color: Colors.danger }]}>🗑️</Text>
                                    </TouchableOpacity>
                                )}
                                <TouchableOpacity style={styles.modalCancelBtn} onPress={resetModal}>
                                    <Text style={styles.modalCancelText}>Cancelar</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.modalSaveBtn, !newTaskTitle.trim() && styles.modalSaveBtnDisabled]}
                                    onPress={addTaskByText}
                                    disabled={!newTaskTitle.trim()}
                                >
                                    <Text style={styles.modalSaveText}>{editingEventId ? 'Guardar Cambios' : 'Agendar 🚀'}</Text>
                                </TouchableOpacity>
                            </View>
                        </Pressable>
                    </Pressable>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
}

// ────────────────────────────────────────────────────────
// Styles
// ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.background,
    },
    // ── Header ──
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: Spacing.xl,
        paddingTop: Spacing.lg,
        paddingBottom: Spacing.sm,
    },
    headerTitle: {
        fontSize: FontSize.xxl,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    viewToggle: {
        flexDirection: 'row',
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        padding: 3,
    },
    viewOption: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 6,
        borderRadius: BorderRadius.lg,
    },
    viewOptionActive: {
        backgroundColor: Colors.primary,
    },
    viewOptionText: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '500',
    },
    viewOptionTextActive: {
        color: Colors.textPrimary,
    },
    // ── Month row ──
    monthRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.lg,
        marginTop: Spacing.sm,
        marginBottom: Spacing.md,
    },
    arrowBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    arrowText: {
        fontSize: 22,
        color: Colors.textPrimary,
        fontWeight: '600',
        marginTop: -2,
    },
    monthLabel: {
        fontSize: FontSize.lg,
        color: Colors.textSecondary,
        fontWeight: '500',
    },
    // ── Week strip ──
    weekStrip: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.sm,
        backgroundColor: Colors.surface,
        marginHorizontal: Spacing.xl,
        borderRadius: BorderRadius.xl,
        marginBottom: Spacing.xl,
    },
    dayColumn: {
        alignItems: 'center',
        gap: 4,
    },
    dayName: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        fontWeight: '500',
        textTransform: 'uppercase',
    },
    dayNameToday: {
        color: Colors.primary,
    },
    dayNameSelected: {
        color: Colors.secondary,
    },
    dayCircle: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayCircleToday: {
        borderWidth: 1.5,
        borderColor: Colors.primary,
    },
    dayCircleSelected: {
        backgroundColor: Colors.primary,
    },
    dayNumber: {
        fontSize: FontSize.md,
        color: Colors.textSecondary,
        fontWeight: '600',
    },
    dayNumberToday: {
        color: Colors.primary,
    },
    dayNumberSelected: {
        color: Colors.textPrimary,
        fontWeight: '700',
    },
    dotContainer: {
        height: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    eventDot: {
        width: 5,
        height: 5,
        borderRadius: 2.5,
        backgroundColor: Colors.secondary,
    },
    // ── Events list ──
    scrollView: {
        flex: 1,
    },
    scrollContent: {
        paddingHorizontal: Spacing.xl,
        paddingBottom: 100,
    },
    eventsHeader: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textPrimary,
        marginBottom: Spacing.lg,
    },
    eventCard: {
        flexDirection: 'row',
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.lg,
        marginBottom: Spacing.sm,
        overflow: 'hidden',
        padding: Spacing.lg,
    },
    eventCardMuted: {
        opacity: 0.5,
    },
    eventCardPressed: {
        opacity: 0.85,
        transform: [{ scale: 0.98 }],
    },
    eventBorder: {
        width: 3,
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        borderTopLeftRadius: BorderRadius.lg,
        borderBottomLeftRadius: BorderRadius.lg,
    },
    eventTimeCol: {
        width: 70,
        marginRight: Spacing.md,
    },
    eventTime: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '600',
    },
    eventContent: {
        flex: 1,
    },
    eventTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        marginBottom: 4,
    },
    eventTitle: {
        fontSize: FontSize.md,
        fontWeight: '500',
        color: Colors.textPrimary,
        flex: 1,
    },
    eventTitleMuted: {
        color: Colors.textMuted,
    },
    aiSparkle: {
        fontSize: 14,
    },
    eventMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
    },
    durationBadge: {
        backgroundColor: Colors.surfaceLight,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 2,
        borderRadius: BorderRadius.sm,
    },
    durationText: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
    },
    eventType: {
        fontSize: FontSize.xs,
        color: Colors.textSecondary,
    },
    // ── Empty state ──
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: Spacing.huge,
    },
    emptyEmoji: {
        fontSize: 44,
        marginBottom: Spacing.md,
    },
    emptyTitle: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textSecondary,
        marginBottom: Spacing.sm,
    },
    emptySubtitle: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        textAlign: 'center',
        maxWidth: 260,
        lineHeight: 18,
    },
    // ── Integration ──
    integrationButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.sm,
        paddingVertical: Spacing.lg,
        borderWidth: 1,
        borderColor: Colors.border,
        borderRadius: BorderRadius.lg,
        borderStyle: 'dashed',
        marginTop: Spacing.xl,
    },
    integrationIcon: {
        fontSize: 18,
    },
    integrationText: {
        fontSize: FontSize.md,
        color: Colors.textSecondary,
    },
    // ── FAB Row ──
    fabRow: {
        position: 'absolute',
        bottom: 100,
        right: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
        zIndex: 100,
    },
    fabMic: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: Colors.primary,
        shadowColor: Colors.primary,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 6,
        elevation: 3,
    },
    fabMicIcon: {
        fontSize: 22,
    },
    fab: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: Colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 8,
        shadowColor: Colors.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 12,
    },
    fabIcon: {
        fontSize: 28,
        color: Colors.textPrimary,
        fontWeight: '300',
        marginTop: -2,
    },
    fabRecording: {
        backgroundColor: Colors.danger,
        shadowColor: Colors.danger,
        transform: [{ scale: 1.1 }],
    },
    recordingToast: {
        position: 'absolute',
        bottom: 160,
        right: 20,
        backgroundColor: 'rgba(255, 71, 87, 0.9)',
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.sm,
        borderRadius: BorderRadius.full,
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 99,
    },
    recordingText: {
        color: Colors.textPrimary,
        fontWeight: '600',
        fontSize: FontSize.sm,
    },
    // ── Modal ──
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.6)',
        justifyContent: 'flex-end',
    },
    modalContent: {
        backgroundColor: Colors.surface,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        padding: Spacing.xxl,
        paddingBottom: 40,
    },
    modalHandle: {
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: Colors.surfaceLight,
        alignSelf: 'center',
        marginBottom: Spacing.lg,
    },
    modalInput: {
        backgroundColor: Colors.background,
        borderRadius: BorderRadius.xl,
        paddingHorizontal: Spacing.lg,
        paddingVertical: 14,
        fontSize: FontSize.lg,
        color: Colors.textPrimary,
        borderWidth: 1,
        borderColor: Colors.border,
        marginBottom: Spacing.lg,
    },
    modalLabel: {
        fontSize: FontSize.sm,
        fontWeight: '600',
        color: Colors.textMuted,
        marginBottom: Spacing.sm,
    },
    importanceRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.sm,
        marginBottom: Spacing.xl,
    },
    importanceChip: {
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.sm,
        borderRadius: BorderRadius.lg,
        backgroundColor: Colors.background,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    importanceChipActive: {
        borderColor: Colors.primary,
        backgroundColor: 'rgba(108, 92, 231, 0.15)',
    },
    importanceChipText: {
        fontSize: FontSize.sm,
        color: Colors.textSecondary,
    },
    importanceChipTextActive: {
        color: Colors.primaryLight,
        fontWeight: '600',
    },
    modalActions: {
        flexDirection: 'row',
        gap: Spacing.md,
        marginBottom: Spacing.md,
    },
    modalCancelBtn: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: BorderRadius.xl,
        backgroundColor: Colors.background,
        alignItems: 'center',
    },
    modalCancelText: {
        fontSize: FontSize.md,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    modalSaveBtn: {
        flex: 2,
        paddingVertical: 14,
        borderRadius: BorderRadius.xl,
        backgroundColor: Colors.primary,
        alignItems: 'center',
    },
    modalSaveBtnDisabled: {
        backgroundColor: Colors.surfaceLight,
    },
    modalSaveText: {
        fontSize: FontSize.md,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    modalHint: {
        textAlign: 'center',
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        marginTop: Spacing.sm,
    },
    // ── Type Toggle ──
    typeToggleRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
        marginBottom: Spacing.lg,
    },
    typeToggle: {
        flex: 1,
        paddingVertical: 10,
        borderRadius: BorderRadius.lg,
        backgroundColor: Colors.background,
        alignItems: 'center',
        borderWidth: 1.5,
        borderColor: Colors.border,
    },
    typeToggleActive: {
        borderColor: Colors.primary,
        backgroundColor: 'rgba(108, 92, 231, 0.12)',
    },
    typeToggleText: {
        fontSize: FontSize.md,
        fontWeight: '600',
        color: Colors.textMuted,
    },
    typeToggleTextActive: {
        color: Colors.primaryLight,
    },
    // ── AI Suggestion ──
    aiSuggestionBanner: {
        backgroundColor: 'rgba(108, 92, 231, 0.1)',
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        marginBottom: Spacing.lg,
        borderLeftWidth: 3,
        borderLeftColor: Colors.primary,
    },
    aiSuggestionText: {
        fontSize: FontSize.sm,
        color: Colors.primaryLight,
        fontWeight: '500',
    },
    // ── Date / Time ──
    dateTimeRow: {
        flexDirection: 'row',
        gap: Spacing.md,
        marginBottom: Spacing.lg,
    },
    dateTimeField: {
        flex: 1,
    },
    dateTimeInput: {
        backgroundColor: Colors.background,
        borderRadius: BorderRadius.lg,
        paddingHorizontal: Spacing.md,
        paddingVertical: 10,
        fontSize: FontSize.md,
        color: Colors.textPrimary,
        borderWidth: 1,
        borderColor: Colors.border,
        marginTop: Spacing.xs,
    },
});
