import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Animated,
} from 'react-native';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { db, auth } from '@/config/firebase';
import {
    collection, query, where, onSnapshot, orderBy,
} from 'firebase/firestore';

// ────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────

function getGreeting(): { emoji: string; text: string } {
    const hour = new Date().getHours();
    if (hour < 6) return { emoji: '🌙', text: 'Buenas noches' };
    if (hour < 12) return { emoji: '☀️', text: 'Buenos días' };
    if (hour < 18) return { emoji: '🌤️', text: 'Buenas tardes' };
    return { emoji: '🌙', text: 'Buenas noches' };
}

function getLocalYYYYMMDD(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getMotivationalQuote(pendingCount: number, overdueCount: number): string {
    if (overdueCount > 3) return '💡 Tienes varias tareas vencidas. Concéntrate en las más importantes primero.';
    if (overdueCount > 0) return '⚡ Hay tareas vencidas. Un paso a la vez, empieza por la más urgente.';
    if (pendingCount === 0) return '🎉 ¡Estás al día! Aprovecha para planificar o descansar.';
    if (pendingCount <= 3) return '💪 Día ligero. Un buen momento para adelantar trabajo.';
    if (pendingCount <= 6) return '🎯 Día productivo por delante. ¡Tú puedes!';
    return '🔥 Día intenso. Prioriza lo urgente y delega lo que puedas.';
}

// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

interface BriefingData {
    pendingToday: number;
    pendingTotal: number;
    overdue: number;
    eventsToday: number;
    completedToday: number;
    topPriorityTask: string | null;
}

// ────────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────────

export function DailyBriefing() {
    const [data, setData] = useState<BriefingData>({
        pendingToday: 0,
        pendingTotal: 0,
        overdue: 0,
        eventsToday: 0,
        completedToday: 0,
        topPriorityTask: null,
    });
    const [collapsed, setCollapsed] = useState(false);
    const [fadeAnim] = useState(new Animated.Value(0));

    const greeting = getGreeting();
    const firstName = auth.currentUser?.displayName?.split(' ')[0] || 'ahí';
    const todayStr = getLocalYYYYMMDD();

    // Animate in
    useEffect(() => {
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
        }).start();
    }, []);

    // Fetch task stats
    useEffect(() => {
        const user = auth.currentUser;
        if (!user) return;

        const qTasks = query(
            collection(db, 'tareas'),
            where('user_id', '==', user.uid),
        );

        const qEvents = query(
            collection(db, 'eventos_calendario'),
            where('user_id', '==', user.uid),
            where('fecha_inicio', '==', todayStr),
        );

        const unsub1 = onSnapshot(qTasks, (snap) => {
            const tasks = snap.docs.map((d) => d.data());
            const pending = tasks.filter((t) => !t.completada);
            const completed = tasks.filter((t) => t.completada);

            // Overdue: has fecha_limite before today and not completed
            const overdue = pending.filter((t) => {
                if (!t.fecha_limite) return false;
                return t.fecha_limite < todayStr;
            });

            // Today's tasks
            const pendingToday = pending.filter((t) => t.fecha_limite === todayStr);

            // Top priority
            const importanceOrder = ['urgente', 'alta', 'media', 'baja'];
            const sorted = [...pending].sort((a, b) => {
                return importanceOrder.indexOf(a.importancia || 'baja') - importanceOrder.indexOf(b.importancia || 'baja');
            });

            setData((prev) => ({
                ...prev,
                pendingToday: pendingToday.length,
                pendingTotal: pending.length,
                overdue: overdue.length,
                completedToday: completed.length,
                topPriorityTask: sorted[0]?.titulo || null,
            }));
        });

        const unsub2 = onSnapshot(qEvents, (snap) => {
            setData((prev) => ({
                ...prev,
                eventsToday: snap.docs.length,
            }));
        });

        return () => {
            unsub1();
            unsub2();
        };
    }, []);

    const quote = useMemo(
        () => getMotivationalQuote(data.pendingTotal, data.overdue),
        [data.pendingTotal, data.overdue]
    );

    if (collapsed) {
        return (
            <TouchableOpacity
                style={styles.collapsedCard}
                onPress={() => setCollapsed(false)}
            >
                <Text style={styles.collapsedText}>
                    {greeting.emoji} {greeting.text}, {firstName} · {data.pendingTotal} pendientes
                </Text>
                <Text style={styles.expandIcon}>▾</Text>
            </TouchableOpacity>
        );
    }

    return (
        <Animated.View style={[styles.card, { opacity: fadeAnim }]}>
            {/* Header */}
            <View style={styles.cardHeader}>
                <View style={styles.greetingRow}>
                    <Text style={styles.greetingEmoji}>{greeting.emoji}</Text>
                    <View>
                        <Text style={styles.greeting}>{greeting.text}, {firstName}</Text>
                        <Text style={styles.dateText}>
                            {new Date().toLocaleDateString('es-MX', {
                                weekday: 'long',
                                day: 'numeric',
                                month: 'long',
                            })}
                        </Text>
                    </View>
                </View>
                <TouchableOpacity onPress={() => setCollapsed(true)} style={styles.collapseBtn}>
                    <Text style={styles.collapseIcon}>▴</Text>
                </TouchableOpacity>
            </View>

            {/* Stats pills */}
            <View style={styles.pillRow}>
                {data.overdue > 0 && (
                    <View style={[styles.pill, styles.pillDanger]}>
                        <Text style={styles.pillText}>🔴 {data.overdue} vencidas</Text>
                    </View>
                )}
                <View style={styles.pill}>
                    <Text style={styles.pillText}>📋 {data.pendingTotal} pendientes</Text>
                </View>
                {data.eventsToday > 0 && (
                    <View style={[styles.pill, styles.pillInfo]}>
                        <Text style={styles.pillText}>📅 {data.eventsToday} eventos hoy</Text>
                    </View>
                )}
            </View>

            {/* Top priority */}
            {data.topPriorityTask && (
                <View style={styles.priorityRow}>
                    <Text style={styles.priorityLabel}>🎯 Prioridad #1</Text>
                    <Text style={styles.priorityTask} numberOfLines={1}>{data.topPriorityTask}</Text>
                </View>
            )}

            {/* Motivational quote */}
            <Text style={styles.quote}>{quote}</Text>
        </Animated.View>
    );
}

// ────────────────────────────────────────────────────────
// Styles
// ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    card: {
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        padding: Spacing.lg,
        marginBottom: Spacing.lg,
        borderLeftWidth: 3,
        borderLeftColor: Colors.primary,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: Spacing.md,
    },
    greetingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    greetingEmoji: { fontSize: 28 },
    greeting: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.textPrimary },
    dateText: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 2 },
    collapseBtn: { padding: Spacing.xs },
    collapseIcon: { fontSize: 16, color: Colors.textMuted },

    // ── Pills ──
    pillRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.sm,
        marginBottom: Spacing.md,
    },
    pill: {
        backgroundColor: 'rgba(108, 92, 231, 0.1)',
        paddingHorizontal: Spacing.md,
        paddingVertical: 5,
        borderRadius: BorderRadius.full,
    },
    pillDanger: { backgroundColor: 'rgba(255, 71, 87, 0.12)' },
    pillInfo: { backgroundColor: 'rgba(30, 144, 255, 0.12)' },
    pillText: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: '500' },

    // ── Priority ──
    priorityRow: {
        backgroundColor: 'rgba(255, 165, 2, 0.08)',
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        marginBottom: Spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    priorityLabel: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.warning },
    priorityTask: { flex: 1, fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: '500' },

    // ── Quote ──
    quote: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 18, fontStyle: 'italic' },

    // ── Collapsed ──
    collapsedCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.lg,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        marginBottom: Spacing.md,
    },
    collapsedText: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: '500' },
    expandIcon: { fontSize: 14, color: Colors.textMuted },
});
