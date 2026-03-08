import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Pressable,
    Modal,
    TextInput,
    Alert,
    Animated,
    Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { useBranches, Branch } from '@/contexts/BranchContext';
import { useTimeTracking } from '@/contexts/TimeTrackingContext';
import ProductivityPatterns from '@/components/ProductivityPatterns';

// ────────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────────

const EMOJI_OPTIONS = ['💼', '🏠', '💪', '📚', '🎨', '🛒', '🏛️', '💻', '🎮', '🌱', '📱', '🎯', '✈️', '🍔', '🧪', '🎵'];
const COLOR_OPTIONS = ['#6C5CE7', '#2ED573', '#FF6B2C', '#FF4D8A', '#00D2FF', '#FFA502', '#1E90FF', '#FF4757'];

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────

function formatMinutes(min: number): string {
    if (min < 60) return `${min}m`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatSeconds(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = m.toString().padStart(2, '0');
    const ss = s.toString().padStart(2, '0');
    return h > 0
        ? `${h}:${mm}:${ss}`
        : `${mm}:${ss}`;
}

// ────────────────────────────────────────────────────────
// Branch Card
// ────────────────────────────────────────────────────────

interface BranchCardProps {
    branch: Branch;
    todayMinutes: number;
    weekMinutes: number;
    isActive: boolean;
    isTracking: boolean;
    childCount: number;
    onPress: () => void;
    onLongPress: () => void;
    onStartTimer: () => void;
    onStopTimer: () => void;
}

function BranchCard({
    branch,
    todayMinutes,
    weekMinutes,
    isActive,
    isTracking,
    childCount,
    onPress,
    onLongPress,
    onStartTimer,
    onStopTimer,
}: BranchCardProps) {
    const progress = branch.total_tareas > 0
        ? branch.tareas_completadas / branch.total_tareas
        : 0;

    return (
        <Pressable
            style={({ pressed }) => [
                styles.branchCard,
                isActive && { borderColor: branch.color, borderWidth: 2 },
                pressed && styles.branchCardPressed,
            ]}
            onPress={onPress}
            onLongPress={onLongPress}
        >
            <View style={[styles.branchColorBar, { backgroundColor: branch.color }]} />

            <View style={styles.branchMain}>
                {/* Top row: emoji + name + timer button */}
                <View style={styles.branchTopRow}>
                    <Text style={styles.branchEmoji}>{branch.emoji}</Text>
                    <View style={styles.branchInfo}>
                        <Text style={styles.branchName} numberOfLines={1}>{branch.nombre}</Text>
                        {childCount > 0 && (
                            <Text style={styles.branchChildCount}>{childCount} sub-ramas</Text>
                        )}
                    </View>
                    <TouchableOpacity
                        style={[
                            styles.timerBtn,
                            isTracking && { backgroundColor: Colors.danger },
                            !isTracking && { backgroundColor: `${branch.color}22`, borderColor: branch.color },
                        ]}
                        onPress={isTracking ? onStopTimer : onStartTimer}
                    >
                        <Text style={styles.timerBtnText}>
                            {isTracking ? '⏹' : '▶'}
                        </Text>
                    </TouchableOpacity>
                </View>

                {/* Stats row */}
                <View style={styles.branchStats}>
                    <View style={styles.statItem}>
                        <Text style={styles.statValue}>{formatMinutes(todayMinutes)}</Text>
                        <Text style={styles.statLabel}>Hoy</Text>
                    </View>
                    <View style={styles.statDivider} />
                    <View style={styles.statItem}>
                        <Text style={styles.statValue}>{formatMinutes(weekMinutes)}</Text>
                        <Text style={styles.statLabel}>Semana</Text>
                    </View>
                    <View style={styles.statDivider} />
                    <View style={styles.statItem}>
                        <Text style={styles.statValue}>{branch.total_tareas}</Text>
                        <Text style={styles.statLabel}>Tareas</Text>
                    </View>
                </View>

                {/* Progress bar */}
                {branch.total_tareas > 0 && (
                    <View style={styles.progressRow}>
                        <View style={styles.progressBar}>
                            <View style={[styles.progressFill, { width: `${progress * 100}%`, backgroundColor: branch.color }]} />
                        </View>
                        <Text style={styles.progressText}>{Math.round(progress * 100)}%</Text>
                    </View>
                )}
            </View>
        </Pressable>
    );
}

// ────────────────────────────────────────────────────────
// Floating Timer Widget
// ────────────────────────────────────────────────────────

function FloatingTimer() {
    const { activeSession, stopTracking, isTracking } = useTimeTracking();
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (isTracking) {
            const anim = Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.05, duration: 1000, useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
                ])
            );
            anim.start();
            return () => anim.stop();
        }
    }, [isTracking]);

    if (!activeSession) return null;

    return (
        <Animated.View style={[styles.floatingTimer, { transform: [{ scale: pulseAnim }] }]}>
            <View style={[styles.timerIndicator, { backgroundColor: activeSession.rama_color }]} />
            <Text style={styles.floatingTimerEmoji}>{activeSession.rama_emoji}</Text>
            <View style={styles.floatingTimerInfo}>
                <Text style={styles.floatingTimerName} numberOfLines={1}>{activeSession.rama_nombre}</Text>
                <Text style={[styles.floatingTimerTime, { color: activeSession.rama_color }]}>
                    {formatSeconds(activeSession.elapsedSeconds)}
                </Text>
            </View>
            <TouchableOpacity
                style={styles.floatingTimerStop}
                onPress={() => stopTracking()}
            >
                <Text style={styles.floatingTimerStopText}>⏹</Text>
            </TouchableOpacity>
        </Animated.View>
    );
}

// ────────────────────────────────────────────────────────
// Interruption Modal
// ────────────────────────────────────────────────────────

function InterruptionModal({
    visible,
    onClose,
    onSubmit,
}: {
    visible: boolean;
    onClose: () => void;
    onSubmit: (note: string) => void;
}) {
    const [note, setNote] = useState('');

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <Pressable style={styles.modalOverlay} onPress={onClose}>
                <Pressable style={styles.modalContent} onPress={() => { }}>
                    <View style={styles.modalHandle} />
                    <Text style={styles.interruptTitle}>⚡ Me interrumpieron</Text>
                    <Text style={styles.interruptSubtitle}>
                        Anota rápidamente de qué se trata y pausaré tu sesión actual.
                    </Text>
                    <TextInput
                        style={styles.modalInput}
                        placeholder="Ej: Me llamaron del trabajo, revisión urgente..."
                        placeholderTextColor={Colors.textMuted}
                        value={note}
                        onChangeText={setNote}
                        autoFocus
                        multiline
                    />
                    <View style={styles.modalActions}>
                        <TouchableOpacity style={styles.modalCancelBtn} onPress={onClose}>
                            <Text style={styles.modalCancelText}>Cancelar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.modalSaveBtn, { backgroundColor: Colors.warning }]}
                            onPress={() => {
                                onSubmit(note || 'Interrupción sin nota');
                                setNote('');
                                onClose();
                            }}
                        >
                            <Text style={styles.modalSaveText}>Pausar y Anotar ⚡</Text>
                        </TouchableOpacity>
                    </View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

// ────────────────────────────────────────────────────────
// Weekly Analytics Bar Chart
// ────────────────────────────────────────────────────────

function WeeklyAnalytics() {
    const { sessions } = useTimeTracking();
    const { branches } = useBranches();

    // Calculate minutes per branch this week
    const branchMinutes = new Map<string, { nombre: string; emoji: string; color: string; minutes: number }>();

    sessions.forEach((s) => {
        if (!s.fin) return;
        const existing = branchMinutes.get(s.rama_id);
        if (existing) {
            existing.minutes += s.duracion_min;
        } else {
            const branch = branches.find((b) => b.id === s.rama_id);
            branchMinutes.set(s.rama_id, {
                nombre: s.rama_nombre || branch?.nombre || '?',
                emoji: s.rama_emoji || branch?.emoji || '📁',
                color: branch?.color || Colors.primary,
                minutes: s.duracion_min,
            });
        }
    });

    const entries = Array.from(branchMinutes.values()).sort((a, b) => b.minutes - a.minutes);
    const maxMinutes = Math.max(...entries.map((e) => e.minutes), 1);
    const totalMinutes = entries.reduce((sum, e) => sum + e.minutes, 0);

    if (entries.length === 0) {
        return (
            <View style={styles.analyticsEmpty}>
                <Text style={styles.analyticsEmptyIcon}>📊</Text>
                <Text style={styles.analyticsEmptyText}>
                    Empieza a rastrear tu tiempo para ver analíticas aquí
                </Text>
            </View>
        );
    }

    return (
        <View style={styles.analytics}>
            <View style={styles.analyticsTotalRow}>
                <Text style={styles.analyticsTotalLabel}>Total esta semana</Text>
                <Text style={styles.analyticsTotalValue}>{formatMinutes(totalMinutes)}</Text>
            </View>
            {entries.map((entry) => {
                const pct = Math.round((entry.minutes / totalMinutes) * 100);
                return (
                    <View key={entry.nombre} style={styles.analyticsRow}>
                        <View style={styles.analyticsLabel}>
                            <Text style={styles.analyticsEmoji}>{entry.emoji}</Text>
                            <Text style={styles.analyticsName} numberOfLines={1}>{entry.nombre}</Text>
                            <Text style={styles.analyticsPct}>{pct}%</Text>
                        </View>
                        <View style={styles.analyticsBarBg}>
                            <View
                                style={[
                                    styles.analyticsBarFill,
                                    {
                                        width: `${(entry.minutes / maxMinutes) * 100}%`,
                                        backgroundColor: entry.color,
                                    },
                                ]}
                            />
                        </View>
                        <Text style={styles.analyticsTime}>{formatMinutes(entry.minutes)}</Text>
                    </View>
                );
            })}
        </View>
    );
}

// ────────────────────────────────────────────────────────
// Main Screen
// ────────────────────────────────────────────────────────

export default function RamasScreen() {
    const {
        branches, activeBranch, setActiveBranch,
        addBranch, updateBranch, deleteBranch,
        getRootBranches, getChildBranches,
    } = useBranches();

    const {
        activeSession, isTracking,
        startTracking, stopTracking, pauseForInterruption,
        getTodayMinutes, getWeekMinutes,
    } = useTimeTracking();

    const [showAddModal, setShowAddModal] = useState(false);
    const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
    const [newName, setNewName] = useState('');
    const [newEmoji, setNewEmoji] = useState('📁');
    const [newColor, setNewColor] = useState('#6C5CE7');
    const [parentId, setParentId] = useState<string | null>(null);
    const [showInterruptModal, setShowInterruptModal] = useState(false);
    const [viewingBranch, setViewingBranch] = useState<string | null>(null);

    const [viewMode, setViewMode] = useState<'branches' | 'analytics'>('branches');

    const rootBranches = getRootBranches();

    const resetModal = () => {
        setNewName('');
        setNewEmoji('📁');
        setNewColor('#6C5CE7');
        setParentId(null);
        setEditingBranch(null);
        setShowAddModal(false);
    };

    const handleSave = async () => {
        if (!newName.trim()) return;
        if (editingBranch) {
            await updateBranch(editingBranch.id, {
                nombre: newName.trim(),
                emoji: newEmoji,
                color: newColor,
            });
        } else {
            await addBranch({
                nombre: newName.trim(),
                emoji: newEmoji,
                color: newColor,
                parent_id: parentId,
            });
        }
        resetModal();
    };

    const handleDelete = async () => {
        if (!editingBranch) return;
        Alert.alert(
            'Eliminar Rama',
            `¿Seguro que quieres eliminar "${editingBranch.nombre}"?`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Eliminar',
                    style: 'destructive',
                    onPress: async () => {
                        await deleteBranch(editingBranch.id);
                        resetModal();
                    },
                },
            ]
        );
    };

    const openEdit = (branch: Branch) => {
        setEditingBranch(branch);
        setNewName(branch.nombre);
        setNewEmoji(branch.emoji);
        setNewColor(branch.color);
        setShowAddModal(true);
    };

    const openAddChild = (parentBranchId: string) => {
        setParentId(parentBranchId);
        setShowAddModal(true);
    };

    const displayBranches = viewingBranch
        ? getChildBranches(viewingBranch)
        : rootBranches;

    const parentBranch = viewingBranch
        ? branches.find((b) => b.id === viewingBranch) || null
        : null;

    return (
        <SafeAreaView style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <View>
                    <Text style={styles.headerTitle}>
                        {parentBranch ? parentBranch.nombre : 'Ramas'}
                    </Text>
                    {parentBranch && (
                        <TouchableOpacity onPress={() => setViewingBranch(null)}>
                            <Text style={styles.backLink}>‹ Volver a raíz</Text>
                        </TouchableOpacity>
                    )}
                </View>
                <View style={styles.viewToggle}>
                    <TouchableOpacity
                        style={[styles.viewBtn, viewMode === 'branches' && styles.viewBtnActive]}
                        onPress={() => setViewMode('branches')}
                    >
                        <Text style={[styles.viewBtnText, viewMode === 'branches' && styles.viewBtnTextActive]}>🌳</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.viewBtn, viewMode === 'analytics' && styles.viewBtnActive]}
                        onPress={() => setViewMode('analytics')}
                    >
                        <Text style={[styles.viewBtnText, viewMode === 'analytics' && styles.viewBtnTextActive]}>📊</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Floating timer */}
            <FloatingTimer />

            <ScrollView
                style={styles.scrollView}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                {viewMode === 'analytics' ? (
                    <>
                        <Text style={styles.sectionTitle}>📊 Analíticas de la Semana</Text>
                        <WeeklyAnalytics />
                        <ProductivityPatterns />
                    </>
                ) : (
                    <>
                        {/* Interruption button (when tracking) */}
                        {isTracking && (
                            <TouchableOpacity
                                style={styles.interruptBtn}
                                onPress={() => setShowInterruptModal(true)}
                            >
                                <Text style={styles.interruptBtnText}>⚡ Me interrumpieron</Text>
                            </TouchableOpacity>
                        )}

                        {/* Branch list */}
                        {displayBranches.map((branch) => {
                            const childCount = getChildBranches(branch.id).length;
                            const branchIsTracking = isTracking && activeSession?.rama_id === branch.id;

                            return (
                                <BranchCard
                                    key={branch.id}
                                    branch={branch}
                                    todayMinutes={getTodayMinutes(branch.id)}
                                    weekMinutes={getWeekMinutes(branch.id)}
                                    isActive={activeBranch?.id === branch.id}
                                    isTracking={branchIsTracking}
                                    childCount={childCount}
                                    onPress={() => {
                                        if (childCount > 0) {
                                            setViewingBranch(branch.id);
                                        } else {
                                            setActiveBranch(branch);
                                        }
                                    }}
                                    onLongPress={() => openEdit(branch)}
                                    onStartTimer={() => startTracking(branch.id, branch.nombre, branch.emoji, branch.color)}
                                    onStopTimer={() => stopTracking()}
                                />
                            );
                        })}

                        {displayBranches.length === 0 && (
                            <View style={styles.emptyState}>
                                <Text style={styles.emptyIcon}>🌿</Text>
                                <Text style={styles.emptyText}>
                                    {parentBranch ? 'No hay sub-ramas aún' : 'No hay ramas creadas'}
                                </Text>
                            </View>
                        )}

                        {/* Add buttons */}
                        <View style={styles.addButtonRow}>
                            <TouchableOpacity
                                style={styles.addBtn}
                                onPress={() => {
                                    setParentId(viewingBranch);
                                    setShowAddModal(true);
                                }}
                            >
                                <Text style={styles.addBtnText}>+ Crear Rama</Text>
                            </TouchableOpacity>
                            {viewingBranch && (
                                <TouchableOpacity
                                    style={[styles.addBtn, { backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border }]}
                                    onPress={() => {
                                        setParentId(viewingBranch);
                                        setShowAddModal(true);
                                    }}
                                >
                                    <Text style={[styles.addBtnText, { color: Colors.textSecondary }]}>+ Sub-rama</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </>
                )}
            </ScrollView>

            {/* ── Add/Edit Branch Modal ── */}
            <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={resetModal}>
                <Pressable style={styles.modalOverlay} onPress={resetModal}>
                    <Pressable style={styles.modalContent} onPress={() => { }}>
                        <View style={styles.modalHandle} />
                        <Text style={styles.modalTitle}>
                            {editingBranch ? 'Editar Rama' : 'Nueva Rama'}
                        </Text>

                        {/* Preview */}
                        <View style={[styles.previewCard, { borderLeftColor: newColor }]}>
                            <Text style={styles.previewEmoji}>{newEmoji}</Text>
                            <Text style={styles.previewName}>{newName || 'Nombre...'}</Text>
                        </View>

                        <TextInput
                            style={styles.modalInput}
                            placeholder="Nombre de la rama"
                            placeholderTextColor={Colors.textMuted}
                            value={newName}
                            onChangeText={setNewName}
                            autoFocus
                        />

                        {/* Emoji picker */}
                        <Text style={styles.pickerLabel}>Ícono</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.emojiRow}>
                            {EMOJI_OPTIONS.map((emoji) => (
                                <TouchableOpacity
                                    key={emoji}
                                    style={[styles.emojiOption, newEmoji === emoji && styles.emojiOptionActive]}
                                    onPress={() => setNewEmoji(emoji)}
                                >
                                    <Text style={styles.emojiOptionText}>{emoji}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>

                        {/* Color picker */}
                        <Text style={styles.pickerLabel}>Color</Text>
                        <View style={styles.colorRow}>
                            {COLOR_OPTIONS.map((color) => (
                                <TouchableOpacity
                                    key={color}
                                    style={[
                                        styles.colorOption,
                                        { backgroundColor: color },
                                        newColor === color && styles.colorOptionActive,
                                    ]}
                                    onPress={() => setNewColor(color)}
                                />
                            ))}
                        </View>

                        <View style={styles.modalActions}>
                            {editingBranch && (
                                <TouchableOpacity
                                    style={[styles.modalCancelBtn, { flex: 0.5, backgroundColor: 'rgba(255, 107, 129, 0.1)' }]}
                                    onPress={handleDelete}
                                >
                                    <Text style={[styles.modalCancelText, { color: Colors.danger }]}>🗑️</Text>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity style={styles.modalCancelBtn} onPress={resetModal}>
                                <Text style={styles.modalCancelText}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.modalSaveBtn, !newName.trim() && styles.modalSaveBtnDisabled]}
                                onPress={handleSave}
                                disabled={!newName.trim()}
                            >
                                <Text style={styles.modalSaveText}>{editingBranch ? 'Guardar' : 'Crear 🌳'}</Text>
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ── Interruption Modal ── */}
            <InterruptionModal
                visible={showInterruptModal}
                onClose={() => setShowInterruptModal(false)}
                onSubmit={(note) => pauseForInterruption(note)}
            />
        </SafeAreaView>
    );
}

// ────────────────────────────────────────────────────────
// Styles
// ────────────────────────────────────────────────────────

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: Spacing.xl,
        paddingTop: Spacing.lg,
        paddingBottom: Spacing.md,
    },
    headerTitle: { fontSize: FontSize.hero, fontWeight: '700', color: Colors.textPrimary },
    backLink: { fontSize: FontSize.sm, color: Colors.primary, marginTop: 2 },
    viewToggle: { flexDirection: 'row', backgroundColor: Colors.surface, borderRadius: BorderRadius.lg, padding: 3 },
    viewBtn: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.md },
    viewBtnActive: { backgroundColor: Colors.primary },
    viewBtnText: { fontSize: 18 },
    viewBtnTextActive: {},
    scrollView: { flex: 1 },
    scrollContent: { paddingHorizontal: Spacing.xl, paddingBottom: 120 },
    sectionTitle: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary, marginBottom: Spacing.lg, marginTop: Spacing.md },

    // ── Branch Card ──
    branchCard: {
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        marginBottom: Spacing.md,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'transparent',
    },
    branchCardPressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
    branchColorBar: { height: 3, width: '100%' },
    branchMain: { padding: Spacing.lg },
    branchTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
    branchEmoji: { fontSize: 28, marginRight: Spacing.md },
    branchInfo: { flex: 1 },
    branchName: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },
    branchChildCount: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
    timerBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
    },
    timerBtnText: { fontSize: 16 },
    branchStats: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
    statItem: { flex: 1, alignItems: 'center' },
    statValue: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.textPrimary },
    statLabel: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
    statDivider: { width: 1, height: 24, backgroundColor: Colors.border },
    progressRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    progressBar: { flex: 1, height: 4, backgroundColor: Colors.surfaceLight, borderRadius: 2, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 2 },
    progressText: { fontSize: FontSize.xs, color: Colors.textMuted, width: 32, textAlign: 'right' },

    // ── Floating Timer ──
    floatingTimer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        marginHorizontal: Spacing.xl,
        marginBottom: Spacing.md,
        borderRadius: BorderRadius.xl,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.border,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 6,
    },
    timerIndicator: { width: 4, height: 32, borderRadius: 2, marginRight: Spacing.md },
    floatingTimerEmoji: { fontSize: 22, marginRight: Spacing.sm },
    floatingTimerInfo: { flex: 1 },
    floatingTimerName: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: '500' },
    floatingTimerTime: { fontSize: FontSize.xxl, fontWeight: '700', fontVariant: ['tabular-nums'] },
    floatingTimerStop: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: Colors.danger,
        alignItems: 'center',
        justifyContent: 'center',
    },
    floatingTimerStopText: { fontSize: 14, color: Colors.textPrimary },

    // ── Interruption ──
    interruptBtn: {
        backgroundColor: 'rgba(255, 165, 2, 0.12)',
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        marginBottom: Spacing.lg,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: Colors.warning,
    },
    interruptBtnText: { fontSize: FontSize.md, fontWeight: '600', color: Colors.warning },
    interruptTitle: { fontSize: FontSize.xxl, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.sm },
    interruptSubtitle: { fontSize: FontSize.md, color: Colors.textSecondary, marginBottom: Spacing.lg, lineHeight: 20 },

    // ── Empty ──
    emptyState: { alignItems: 'center', paddingVertical: Spacing.huge },
    emptyIcon: { fontSize: 48, marginBottom: Spacing.md },
    emptyText: { fontSize: FontSize.md, color: Colors.textMuted, textAlign: 'center' },

    // ── Add ──
    addButtonRow: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md },
    addBtn: {
        flex: 1,
        paddingVertical: 14,
        borderRadius: BorderRadius.xl,
        backgroundColor: Colors.primary,
        alignItems: 'center',
    },
    addBtnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.textPrimary },

    // ── Modal ──
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
    modalContent: { backgroundColor: Colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: Spacing.xxl, paddingBottom: 40 },
    modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.surfaceLight, alignSelf: 'center', marginBottom: Spacing.lg },
    modalTitle: { fontSize: FontSize.xxl, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.lg },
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
    modalActions: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.md },
    modalCancelBtn: { flex: 1, paddingVertical: 14, borderRadius: BorderRadius.xl, backgroundColor: Colors.background, alignItems: 'center' },
    modalCancelText: { fontSize: FontSize.md, fontWeight: '600', color: Colors.textSecondary },
    modalSaveBtn: { flex: 2, paddingVertical: 14, borderRadius: BorderRadius.xl, backgroundColor: Colors.primary, alignItems: 'center' },
    modalSaveBtnDisabled: { backgroundColor: Colors.surfaceLight },
    modalSaveText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.textPrimary },

    // ── Preview ──
    previewCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.background,
        borderRadius: BorderRadius.lg,
        padding: Spacing.md,
        marginBottom: Spacing.lg,
        borderLeftWidth: 4,
        gap: Spacing.sm,
    },
    previewEmoji: { fontSize: 24 },
    previewName: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.textPrimary },

    // ── Pickers ──
    pickerLabel: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.textMuted, marginBottom: Spacing.sm },
    emojiRow: { marginBottom: Spacing.lg },
    emojiOption: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: Colors.background,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: Spacing.sm,
        borderWidth: 1.5,
        borderColor: 'transparent',
    },
    emojiOptionActive: { borderColor: Colors.primary, backgroundColor: 'rgba(108, 92, 231, 0.15)' },
    emojiOptionText: { fontSize: 22 },
    colorRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg, flexWrap: 'wrap' },
    colorOption: {
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: 2.5,
        borderColor: 'transparent',
    },
    colorOptionActive: { borderColor: Colors.textPrimary, transform: [{ scale: 1.2 }] },

    // ── Analytics ──
    analytics: { backgroundColor: Colors.surface, borderRadius: BorderRadius.xl, padding: Spacing.lg },
    analyticsTotalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.lg },
    analyticsTotalLabel: { fontSize: FontSize.md, color: Colors.textSecondary },
    analyticsTotalValue: { fontSize: FontSize.xl, fontWeight: '700', color: Colors.textPrimary },
    analyticsRow: { marginBottom: Spacing.md },
    analyticsLabel: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.xs },
    analyticsEmoji: { fontSize: 16, marginRight: Spacing.xs },
    analyticsName: { flex: 1, fontSize: FontSize.sm, color: Colors.textPrimary, fontWeight: '500' },
    analyticsPct: { fontSize: FontSize.xs, color: Colors.textMuted, marginLeft: Spacing.sm },
    analyticsBarBg: { height: 8, backgroundColor: Colors.surfaceLight, borderRadius: 4, overflow: 'hidden', marginBottom: Spacing.xs },
    analyticsBarFill: { height: '100%', borderRadius: 4 },
    analyticsTime: { fontSize: FontSize.xs, color: Colors.textMuted, textAlign: 'right' },
    analyticsEmpty: { alignItems: 'center', paddingVertical: Spacing.huge, backgroundColor: Colors.surface, borderRadius: BorderRadius.xl },
    analyticsEmptyIcon: { fontSize: 48, marginBottom: Spacing.md },
    analyticsEmptyText: { fontSize: FontSize.md, color: Colors.textMuted, textAlign: 'center', paddingHorizontal: Spacing.xl },
});
