import React, { useState, useRef, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Pressable,
    Animated,
    Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Audio } from 'expo-av';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { storage, db, auth } from '@/config/firebase';
import { collection, addDoc, serverTimestamp, query, where, onSnapshot, orderBy } from 'firebase/firestore';
import { ref, uploadBytesResumable } from 'firebase/storage';

function PulseRing({ delay, size }: { delay: number; size: number }) {
    const scale = useRef(new Animated.Value(1)).current;
    const opacity = useRef(new Animated.Value(0.4)).current;

    useEffect(() => {
        const animation = Animated.loop(
            Animated.sequence([
                Animated.delay(delay),
                Animated.parallel([
                    Animated.timing(scale, {
                        toValue: 1.8,
                        duration: 2000,
                        useNativeDriver: true,
                    }),
                    Animated.timing(opacity, {
                        toValue: 0,
                        duration: 2000,
                        useNativeDriver: true,
                    }),
                ]),
                Animated.parallel([
                    Animated.timing(scale, {
                        toValue: 1,
                        duration: 0,
                        useNativeDriver: true,
                    }),
                    Animated.timing(opacity, {
                        toValue: 0.4,
                        duration: 0,
                        useNativeDriver: true,
                    }),
                ]),
            ])
        );
        animation.start();
        return () => animation.stop();
    }, []);

    return (
        <Animated.View
            style={[
                styles.pulseRing,
                {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    transform: [{ scale }],
                    opacity,
                },
            ]}
        />
    );
}

interface MeetingCardProps {
    id: string;
    titulo: string;
    fecha: string;
    duracion: string;
    estado: string;
    tareas_extraidas: number;
    onPress?: () => void;
}

function MeetingCard({
    titulo,
    fecha,
    duracion,
    estado,
    tareas_extraidas,
    onPress,
}: MeetingCardProps) {
    return (
        <Pressable
            style={({ pressed }) => [
                styles.meetingCard,
                pressed && styles.meetingCardPressed,
            ]}
            onPress={onPress}
        >
            <View style={styles.meetingHeader}>
                <Text style={styles.meetingTitle} numberOfLines={1}>
                    {titulo}
                </Text>
                <View
                    style={[
                        styles.statusBadge,
                        estado === 'completado'
                            ? styles.statusComplete
                            : styles.statusProcessing,
                        estado === 'error' && styles.statusError,
                    ]}
                >
                    <Text style={styles.statusText}>
                        {estado === 'completado' ? '✅ Procesado' : estado === 'error' ? '❌ Error' : '⏳ Procesando...'}
                    </Text>
                </View>
            </View>
            <View style={styles.meetingMeta}>
                <Text style={styles.meetingMetaText}>📅 {fecha}</Text>
                <Text style={styles.meetingMetaText}>⏱️ {duracion}</Text>
            </View>
            {estado === 'completado' && (
                <View style={styles.tasksExtracted}>
                    <Text style={styles.tasksExtractedText}>
                        ✨ {tareas_extraidas} tareas extraídas
                    </Text>
                </View>
            )}
        </Pressable>
    );
}

export default function ReunionScreen() {
    const [isRecording, setIsRecording] = useState(false);
    const [recording, setRecording] = useState<Audio.Recording | null>(null);
    const [timer, setTimer] = useState(0);
    const [meetings, setMeetings] = useState<any[]>([]);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const router = useRouter();

    useEffect(() => {
        // Listen to user's meetings in real-time
        if (!auth.currentUser) return;
        const q = query(
            collection(db, 'juntas_audio'),
            where('user_id', '==', auth.currentUser.uid),
            orderBy('created_at', 'desc')
        );
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const docs = snapshot.docs.map(doc => {
                const data = doc.data();
                let dateStr = '';
                if (data.created_at) {
                    dateStr = data.created_at.toDate().toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
                }
                return {
                    id: doc.id,
                    titulo: data.titulo || 'Nueva Reunión',
                    fecha: dateStr,
                    duracion: data.duracion || '0:00',
                    estado: data.estado || 'cargando',
                    tareas_extraidas: data.tareas_extraidas || 0,
                };
            });
            setMeetings(docs);
        });
        return unsubscribe;
    }, []);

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
                Alert.alert('Error', 'Se requiere permiso del micrófono para grabar.');
                return;
            }

            await Audio.setAudioModeAsync({
                allowsRecordingIOS: true,
                playsInSilentModeIOS: true,
            });

            // Low bitrate Opus configuration to minimize file size (< 25MB ideally)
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
                web: {
                    mimeType: 'audio/webm',
                    bitsPerSecond: 48000,
                },
            });

            setRecording(newRecording);
            setIsRecording(true);
            timerRef.current = setInterval(() => {
                setTimer((prev) => prev + 1);
            }, 1000);
        } catch (err) {
            console.error('Failed to start recording', err);
            Alert.alert('Error', 'No se pudo iniciar la grabación');
        }
    };

    const stopRecording = async () => {
        try {
            if (!recording) return;

            if (timerRef.current) clearInterval(timerRef.current);
            setIsRecording(false);
            const finalTimer = timer;
            setTimer(0);

            try {
                await recording.stopAndUnloadAsync();
            } catch (err) {
                console.warn('Recording may already be unloaded', err);
            }
            const uri = recording.getURI();
            setRecording(null);

            if (!uri) throw new Error('No URI found');
            if (!auth.currentUser) throw new Error('Usuario no logueado');

            // Upload to Firebase
            const userId = auth.currentUser.uid;

            // First create document reference to get ID
            const docRef = await addDoc(collection(db, 'juntas_audio'), {
                user_id: userId,
                titulo: `Junta del ${new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}`,
                duracion: formatTime(finalTimer),
                estado: 'subiendo', // subiendo -> procesando -> completado
                created_at: serverTimestamp(),
            });

            const juntaId = docRef.id;
            const fileRef = ref(storage, `juntas_audio/${userId}/${juntaId}/audio${uri.endsWith('.m4a') ? '.m4a' : '.webm'}`);

            const response = await fetch(uri);
            const blob = await response.blob();

            uploadBytesResumable(fileRef, blob).on('state_changed',
                (snapshot) => {
                    // Progress can be shown here
                },
                (error) => {
                    console.error('Upload failed:', error);
                    Alert.alert('Error de subida', 'No se pudo subir el archivo de audio.');
                },
                () => {
                    console.log('Upload complete! Cloud Function should trigger now.');
                }
            );

        } catch (error) {
            console.error('Failed to stop recording', error);
        }
    };

    const formatTime = (seconds: number) => {
        const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
        const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        return h === '00' ? `${m}:${s}` : `${h}:${m}:${s}`;
    };

    useEffect(() => {
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);

        };
    }, []);

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Reunión</Text>
            </View>

            <ScrollView
                style={styles.scrollView}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.recordArea}>
                    {isRecording && (
                        <>
                            <PulseRing delay={0} size={140} />
                            <PulseRing delay={600} size={180} />
                            <PulseRing delay={1200} size={220} />
                        </>
                    )}

                    <TouchableOpacity
                        style={[
                            styles.recordButton,
                            isRecording && styles.recordButtonActive,
                        ]}
                        onPress={isRecording ? stopRecording : startRecording}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.recordIcon}>🎙️</Text>
                        <Text style={styles.recordLabel}>
                            {isRecording ? 'DETENER' : 'GRABAR'}
                        </Text>
                    </TouchableOpacity>

                    <Text style={styles.recordHint}>
                        {isRecording ? 'Grabando...' : 'Toca para grabar'}
                    </Text>
                    <Text style={styles.timer}>{formatTime(timer)}</Text>
                </View>

                <View style={styles.historySection}>
                    <View style={styles.historyHeader}>
                        <Text style={styles.historyTitle}>Historial de Juntas</Text>
                        <View style={styles.historyBadge}>
                            <Text style={styles.historyBadgeText}>
                                {meetings.length}
                            </Text>
                        </View>
                    </View>

                    {meetings.map((meeting) => (
                        <MeetingCard
                            key={meeting.id}
                            {...meeting}
                            onPress={() => meeting.estado === 'completado' && router.push(`/meeting-detail?id=${meeting.id}`)}
                        />
                    ))}
                    {meetings.length === 0 && (
                        <Text style={styles.emptyText}>No tienes reuniones grabadas aún.</Text>
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    header: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing.sm },
    headerTitle: { fontSize: FontSize.xxl, fontWeight: '700', color: Colors.textPrimary },
    scrollView: { flex: 1 },
    scrollContent: { paddingBottom: 100 },
    recordArea: { alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.xxxl, marginBottom: Spacing.xxl, position: 'relative' },
    pulseRing: { position: 'absolute', borderWidth: 2, borderColor: Colors.primary },
    recordButton: { width: 120, height: 120, borderRadius: 60, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 10, shadowColor: Colors.primary, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.5, shadowRadius: 20, zIndex: 10 },
    recordButtonActive: { backgroundColor: Colors.danger, shadowColor: Colors.danger },
    recordIcon: { fontSize: 32, marginBottom: 4 },
    recordLabel: { fontSize: FontSize.xs, fontWeight: '700', color: Colors.textPrimary, letterSpacing: 1 },
    recordHint: { fontSize: FontSize.md, color: Colors.textMuted, marginTop: Spacing.lg },
    timer: { fontSize: FontSize.xxxl, fontWeight: '300', color: Colors.textSecondary, marginTop: Spacing.sm, fontFamily: 'SpaceMono', letterSpacing: 3 },
    historySection: { paddingHorizontal: Spacing.xl },
    historyHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.lg },
    historyTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
    historyBadge: { backgroundColor: Colors.surfaceLight, paddingHorizontal: 8, paddingVertical: 2, borderRadius: BorderRadius.full },
    historyBadgeText: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' },
    meetingCard: { backgroundColor: Colors.surface, borderRadius: BorderRadius.lg, padding: Spacing.lg, marginBottom: Spacing.sm },
    meetingCardPressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
    meetingHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
    meetingTitle: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textPrimary, flex: 1, marginRight: Spacing.sm },
    statusBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: BorderRadius.full },
    statusComplete: { backgroundColor: 'rgba(46, 213, 115, 0.15)' },
    statusProcessing: { backgroundColor: 'rgba(255, 165, 2, 0.15)' },
    statusError: { backgroundColor: 'rgba(255, 71, 87, 0.15)' },
    statusText: { fontSize: FontSize.xs, fontWeight: '600' },
    meetingMeta: { flexDirection: 'row', gap: Spacing.lg, marginBottom: Spacing.sm },
    meetingMetaText: { fontSize: FontSize.sm, color: Colors.textMuted },
    tasksExtracted: { backgroundColor: 'rgba(108, 92, 231, 0.1)', paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: BorderRadius.sm, alignSelf: 'flex-start' },
    tasksExtractedText: { fontSize: FontSize.xs, color: Colors.primaryLight, fontWeight: '500' },
    emptyText: { color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.lg, fontStyle: 'italic' }
});
