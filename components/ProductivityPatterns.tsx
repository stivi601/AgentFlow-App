import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { useTimeTracking, TimeSession } from '@/contexts/TimeTrackingContext';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BAR_MAX = SCREEN_WIDTH * 0.45;

// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

interface HourBlock {
    hour: number;
    label: string;
    minutes: number;
    intensity: number; // 0-1
}

interface ProductivityPattern {
    peakHours: string[];
    lowHours: string[];
    averageDailyMinutes: number;
    bestDay: string;
    streak: number;
    focusScore: number;
    interruptionRate: number;
    recommendation: string;
}

// ────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function getHourLabel(h: number): string {
    if (h === 0) return '12am';
    if (h < 12) return `${h}am`;
    if (h === 12) return '12pm';
    return `${h - 12}pm`;
}

function getIntensityColor(intensity: number): string {
    if (intensity === 0) return Colors.surfaceLight;
    if (intensity < 0.25) return 'rgba(108, 92, 231, 0.2)';
    if (intensity < 0.5) return 'rgba(108, 92, 231, 0.4)';
    if (intensity < 0.75) return 'rgba(108, 92, 231, 0.65)';
    return Colors.primary;
}

// ────────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────────

export default function ProductivityPatterns() {
    const { sessions, getTodayMinutes, getWeekMinutes } = useTimeTracking();

    const analysis = useMemo((): ProductivityPattern & { heatmap: HourBlock[] } => {
        // Build hour-by-hour heatmap
        const hourTotals: Record<number, number> = {};
        const dayTotals: Record<number, number> = {};
        const daySet = new Set<string>();
        let totalInterruptions = 0;
        let totalSessions = 0;

        for (let h = 6; h <= 23; h++) hourTotals[h] = 0;

        sessions.forEach((s: TimeSession) => {
            if (!s.inicio || !s.fin) return;
            totalSessions++;
            if (s.interrumpida) totalInterruptions++;

            const startHour = s.inicio.getHours();
            hourTotals[startHour] = (hourTotals[startHour] || 0) + s.duracion_min;

            const dayOfWeek = s.inicio.getDay();
            dayTotals[dayOfWeek] = (dayTotals[dayOfWeek] || 0) + s.duracion_min;

            // Track unique days worked
            const dateKey = s.inicio.toISOString().split('T')[0];
            daySet.add(dateKey);
        });

        const maxMinutes = Math.max(...Object.values(hourTotals), 1);

        const heatmap: HourBlock[] = [];
        for (let h = 6; h <= 23; h++) {
            heatmap.push({
                hour: h,
                label: getHourLabel(h),
                minutes: hourTotals[h] || 0,
                intensity: (hourTotals[h] || 0) / maxMinutes,
            });
        }

        // Find peak and low hours
        const sortedHours = [...heatmap].sort((a, b) => b.minutes - a.minutes);
        const peakHours = sortedHours.filter(h => h.minutes > 0).slice(0, 3).map(h => h.label);
        const lowHours = sortedHours.filter(h => h.minutes > 0).slice(-3).reverse().map(h => h.label);

        // Best day
        const bestDayIdx = Object.entries(dayTotals).sort((a, b) => Number(b[1]) - Number(a[1]))[0];
        const bestDay = bestDayIdx ? DAY_NAMES[Number(bestDayIdx[0])] : 'N/A';

        // Average daily minutes
        const daysWorked = daySet.size || 1;
        const totalMinutes = Object.values(hourTotals).reduce((a, b) => a + b, 0);
        const averageDailyMinutes = Math.round(totalMinutes / daysWorked);

        // Streak calculation (consecutive days)
        const sortedDays = [...daySet].sort().reverse();
        let streak = 0;
        const today = new Date();
        for (let i = 0; i < 30; i++) {
            const checkDate = new Date(today);
            checkDate.setDate(checkDate.getDate() - i);
            const key = checkDate.toISOString().split('T')[0];
            if (sortedDays.includes(key)) {
                streak++;
            } else if (i > 0) {
                break;
            }
        }

        // Focus score (0-100)
        const interruptionRate = totalSessions > 0 ? totalInterruptions / totalSessions : 0;
        const focusScore = Math.round(Math.max(0, (1 - interruptionRate) * 100));

        // AI-like recommendation
        let recommendation = '';
        if (peakHours.length > 0) {
            recommendation = `🔥 Tu hora más productiva es ${peakHours[0]}. Agenda tareas complejas ahí.`;
        } else if (totalMinutes === 0) {
            recommendation = '💡 Empieza a trackear tu tiempo para descubrir tus patrones.';
        }
        if (interruptionRate > 0.3) {
            recommendation += ' ⚡ Muchas interrupciones. Prueba bloques de enfoque de 25min.';
        }

        return {
            heatmap,
            peakHours,
            lowHours,
            averageDailyMinutes,
            bestDay,
            streak,
            focusScore,
            interruptionRate,
            recommendation,
        };
    }, [sessions]);

    const todayMin = getTodayMinutes();
    const weekMin = getWeekMinutes();

    return (
        <View style={styles.container}>
            <Text style={styles.title}>📊 Patrones de Productividad</Text>

            {/* Quick Stats Row */}
            <View style={styles.statsRow}>
                <View style={styles.statCard}>
                    <Text style={styles.statValue}>{todayMin}</Text>
                    <Text style={styles.statLabel}>min hoy</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={styles.statValue}>{weekMin}</Text>
                    <Text style={styles.statLabel}>min semana</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statValue, { color: Colors.success }]}>{analysis.focusScore}%</Text>
                    <Text style={styles.statLabel}>enfoque</Text>
                </View>
                <View style={styles.statCard}>
                    <Text style={[styles.statValue, { color: Colors.warning }]}>{analysis.streak}🔥</Text>
                    <Text style={styles.statLabel}>racha</Text>
                </View>
            </View>

            {/* Heatmap */}
            <View style={styles.heatmapContainer}>
                <Text style={styles.sectionLabel}>Mapa de Calor (por hora)</Text>
                <View style={styles.heatmapGrid}>
                    {analysis.heatmap.map((block) => (
                        <View key={block.hour} style={styles.heatmapRow}>
                            <Text style={styles.heatmapLabel}>{block.label}</Text>
                            <View style={styles.heatmapBarContainer}>
                                <View
                                    style={[
                                        styles.heatmapBar,
                                        {
                                            width: block.intensity > 0 ? Math.max(4, block.intensity * BAR_MAX) : 4,
                                            backgroundColor: getIntensityColor(block.intensity),
                                        },
                                    ]}
                                />
                                {block.minutes > 0 && (
                                    <Text style={styles.heatmapMinutes}>{block.minutes}m</Text>
                                )}
                            </View>
                        </View>
                    ))}
                </View>
            </View>

            {/* Insights */}
            {analysis.recommendation !== '' && (
                <View style={styles.insightCard}>
                    <Text style={styles.insightText}>{analysis.recommendation}</Text>
                </View>
            )}

            {/* Peak Info */}
            {analysis.peakHours.length > 0 && (
                <View style={styles.peakRow}>
                    <View style={styles.peakItem}>
                        <Text style={styles.peakLabel}>🟢 Horas pico</Text>
                        <Text style={styles.peakValue}>{analysis.peakHours.join(', ')}</Text>
                    </View>
                    <View style={styles.peakItem}>
                        <Text style={styles.peakLabel}>📅 Mejor día</Text>
                        <Text style={styles.peakValue}>{analysis.bestDay}</Text>
                    </View>
                    <View style={styles.peakItem}>
                        <Text style={styles.peakLabel}>⏱ Promedio/día</Text>
                        <Text style={styles.peakValue}>{analysis.averageDailyMinutes}m</Text>
                    </View>
                </View>
            )}
        </View>
    );
}

// ────────────────────────────────────────────────────────
// Styles
// ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    container: {
        marginTop: Spacing.lg,
        paddingHorizontal: Spacing.md,
    },
    title: {
        fontSize: FontSize.lg,
        fontWeight: '700',
        color: Colors.textPrimary,
        marginBottom: Spacing.md,
    },
    // Stats Row
    statsRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
        marginBottom: Spacing.lg,
    },
    statCard: {
        flex: 1,
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.border,
    },
    statValue: {
        fontSize: FontSize.xl,
        fontWeight: '800',
        color: Colors.primaryLight,
    },
    statLabel: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        marginTop: 2,
    },
    // Heatmap
    heatmapContainer: {
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.border,
        marginBottom: Spacing.md,
    },
    sectionLabel: {
        fontSize: FontSize.sm,
        fontWeight: '600',
        color: Colors.textSecondary,
        marginBottom: Spacing.md,
    },
    heatmapGrid: {
        gap: 3,
    },
    heatmapRow: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 20,
    },
    heatmapLabel: {
        width: 40,
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        textAlign: 'right',
        marginRight: Spacing.sm,
    },
    heatmapBarContainer: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    heatmapBar: {
        height: 14,
        borderRadius: 3,
        minWidth: 4,
    },
    heatmapMinutes: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
    },
    // Insights
    insightCard: {
        backgroundColor: 'rgba(108, 92, 231, 0.08)',
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        marginBottom: Spacing.md,
        borderLeftWidth: 3,
        borderLeftColor: Colors.primary,
    },
    insightText: {
        fontSize: FontSize.sm,
        color: Colors.textPrimary,
        lineHeight: 20,
    },
    // Peak
    peakRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
        marginBottom: Spacing.lg,
    },
    peakItem: {
        flex: 1,
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.lg,
        padding: Spacing.sm,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.border,
    },
    peakLabel: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        marginBottom: 2,
    },
    peakValue: {
        fontSize: FontSize.sm,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
});
