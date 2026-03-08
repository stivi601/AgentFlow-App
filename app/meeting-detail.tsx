import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { db } from '@/config/firebase';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';

export default function MeetingDetailScreen() {
    const { id } = useLocalSearchParams();
    const [meeting, setMeeting] = useState<any>(null);
    const [tasks, setTasks] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function fetchMeetingData() {
            if (!id) return;
            try {
                const docRef = doc(db, 'juntas_audio', id as string);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    setMeeting(docSnap.data());
                }

                const tasksQuery = query(collection(db, 'tareas'), where('junta_origen_id', '==', id));
                const tasksSnap = await getDocs(tasksQuery);
                const fetchedTasks = tasksSnap.docs.map(t => ({ id: t.id, ...t.data() }));
                setTasks(fetchedTasks);
            } catch (error) {
                console.error('Error al cargar junta', error);
            } finally {
                setLoading(false);
            }
        }
        fetchMeetingData();
    }, [id]);

    if (loading) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={Colors.primary} />
            </View>
        );
    }

    if (!meeting) {
        return (
            <View style={styles.loadingContainer}>
                <Text style={styles.title}>Junta no encontrada</Text>
            </View>
        );
    }

    const dateStr = meeting.created_at?.toDate().toLocaleDateString('es-MX', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    }) || '';

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity style={styles.closeButton} onPress={() => router.back()}>
                    <Text style={styles.closeIcon}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.title} numberOfLines={1}>{meeting.titulo || 'Detalles de la Junta'}</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
                <View style={styles.metaRow}>
                    <Text style={styles.metaText}>📅 {dateStr}</Text>
                    <Text style={styles.metaText}>⏱️ {meeting.duracion}</Text>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Resumen Ejecutivo</Text>
                    <View style={styles.summaryBox}>
                        <Text style={styles.summaryText}>{meeting.resumen || 'Sin resumen disponible aún.'}</Text>
                    </View>
                </View>

                <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                        <Text style={styles.sectionTitle}>Tareas Extraídas</Text>
                        <View style={styles.badge}>
                            <Text style={styles.badgeText}>{tasks.length}</Text>
                        </View>
                    </View>

                    {tasks.map(t => (
                        <View key={t.id} style={styles.taskCard}>
                            <View style={styles.taskContent}>
                                <Text style={styles.taskTitle}>{t.titulo}</Text>
                                <View style={styles.taskMeta}>
                                    <Text style={styles.importanceIcon}>
                                        {t.importancia === 'alta' ? '🔥' : t.importancia === 'baja' ? '—' : '🟡'}
                                    </Text>
                                    {t.fecha_limite && <Text style={styles.taskDate}>⏳ {t.fecha_limite}</Text>}
                                </View>
                            </View>
                            <TouchableOpacity style={styles.addButton}>
                                <Text style={styles.addButtonText}>+ Hoy</Text>
                            </TouchableOpacity>
                        </View>
                    ))}
                    {tasks.length === 0 && (
                        <Text style={styles.emptyText}>No se identificaron tareas en esta reunión.</Text>
                    )}
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Transcripción Completa</Text>
                    <View style={styles.transcriptBox}>
                        <Text style={styles.transcriptText}>{meeting.transcripcion}</Text>
                    </View>
                </View>

            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    loadingContainer: { flex: 1, backgroundColor: Colors.background, justifyContent: 'center', alignItems: 'center' },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.xl, paddingTop: Spacing.xl, paddingBottom: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
    closeButton: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
    closeIcon: { fontSize: FontSize.xxl, color: Colors.textMuted },
    title: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.textPrimary, flex: 1, textAlign: 'center' },
    scrollView: { flex: 1 },
    scrollContent: { paddingHorizontal: Spacing.xl, paddingBottom: 100 },
    metaRow: { flexDirection: 'row', justifyContent: 'space-around', marginVertical: Spacing.lg, paddingVertical: Spacing.md, backgroundColor: Colors.surface, borderRadius: BorderRadius.lg },
    metaText: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: '500' },
    section: { marginBottom: Spacing.xxl },
    sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md },
    sectionTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary, marginBottom: Spacing.md },
    summaryBox: { backgroundColor: 'rgba(108, 92, 231, 0.1)', padding: Spacing.lg, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: 'rgba(108, 92, 231, 0.2)' },
    summaryText: { fontSize: FontSize.md, color: Colors.textPrimary, lineHeight: 24 },
    badge: { backgroundColor: Colors.surfaceLight, paddingHorizontal: 8, paddingVertical: 2, borderRadius: BorderRadius.full },
    badgeText: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: '600' },
    taskCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, padding: Spacing.lg, borderRadius: BorderRadius.lg, marginBottom: Spacing.sm },
    taskContent: { flex: 1, marginRight: Spacing.md },
    taskTitle: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: '500', marginBottom: 4 },
    taskMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    importanceIcon: { fontSize: 14 },
    taskDate: { fontSize: FontSize.xs, color: Colors.textMuted },
    addButton: { backgroundColor: Colors.surfaceLight, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.full },
    addButtonText: { fontSize: FontSize.xs, color: Colors.primaryLight, fontWeight: '600' },
    transcriptBox: { backgroundColor: Colors.surface, padding: Spacing.lg, borderRadius: BorderRadius.lg },
    transcriptText: { fontSize: FontSize.sm, color: Colors.textMuted, lineHeight: 22 },
    emptyText: { color: Colors.textMuted, fontStyle: 'italic', fontSize: FontSize.sm }
});
