import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Switch,
    Alert,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/config/firebase';
import { doc, getDoc, updateDoc } from 'firebase/firestore';

const ACCENT_COLORS = ['#6C5CE7', '#00D2FF', '#2ED573', '#FF6B2C', '#FF4D8A'];

// ────────────────────────────────────────────────────────
// Reusable Components
// ────────────────────────────────────────────────────────

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <View style={styles.group}>
            <Text style={styles.groupTitle}>{title}</Text>
            <View style={styles.groupContent}>{children}</View>
        </View>
    );
}

interface SettingsRowProps {
    label: string;
    icon?: string;
    value?: string;
    rightComponent?: React.ReactNode;
    onPress?: () => void;
    danger?: boolean;
    isLast?: boolean;
}

function SettingsRow({ label, icon, value, rightComponent, onPress, danger, isLast }: SettingsRowProps) {
    return (
        <TouchableOpacity
            style={[styles.row, isLast && styles.rowLast]}
            onPress={onPress}
            activeOpacity={onPress ? 0.7 : 1}
        >
            <View style={styles.rowLeft}>
                {icon ? <Text style={styles.rowIcon}>{icon}</Text> : null}
                <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>
                    {label}
                </Text>
            </View>
            {rightComponent || (
                <View style={styles.rowRight}>
                    <Text style={styles.rowValue}>{value}</Text>
                    {onPress && <Text style={styles.chevron}>›</Text>}
                </View>
            )}
        </TouchableOpacity>
    );
}

// ────────────────────────────────────────────────────────
// Main Screen
// ────────────────────────────────────────────────────────

interface UserPrefs {
    nivel_proactividad: string;
    color_tema: string;
    integraciones: {
        google_cal: boolean;
        outlook: boolean;
    };
    notificaciones: boolean;
    hora_resumen: string;
}

const DEFAULT_PREFS: UserPrefs = {
    nivel_proactividad: 'medio',
    color_tema: '#6C5CE7',
    integraciones: { google_cal: false, outlook: false },
    notificaciones: true,
    hora_resumen: '8:00 AM',
};

export default function ConfigScreen() {
    const { user, signOut } = useAuth();
    const [prefs, setPrefs] = useState<UserPrefs>(DEFAULT_PREFS);
    const [plan, setPlan] = useState('free');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // ── Fetch preferences from Firestore ──
    useEffect(() => {
        if (!user) {
            setLoading(false);
            return;
        }
        (async () => {
            try {
                const userRef = doc(db, 'users', user.uid);
                const snap = await getDoc(userRef);
                if (snap.exists()) {
                    const data = snap.data();
                    setPlan(data.plan || 'free');
                    if (data.preferencias_asistente) {
                        setPrefs({
                            ...DEFAULT_PREFS,
                            ...data.preferencias_asistente,
                            integraciones: {
                                ...DEFAULT_PREFS.integraciones,
                                ...data.preferencias_asistente?.integraciones,
                            },
                        });
                    }
                }
            } catch (e) {
                console.error('Error loading prefs:', e);
            } finally {
                setLoading(false);
            }
        })();
    }, [user]);

    // ── Save preferences to Firestore ──
    const savePrefs = async (newPrefs: Partial<UserPrefs>) => {
        if (!user) return;
        const merged = { ...prefs, ...newPrefs };
        setPrefs(merged);
        setSaving(true);
        try {
            const userRef = doc(db, 'users', user.uid);
            await updateDoc(userRef, { preferencias_asistente: merged });
        } catch (e) {
            console.error('Error saving prefs:', e);
        } finally {
            setSaving(false);
        }
    };

    // ── Sign out ──
    const handleSignOut = () => {
        Alert.alert(
            'Cerrar sesión',
            '¿Estás seguro de que deseas salir?',
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Cerrar sesión',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await signOut();
                        } catch (e) {
                            console.error('Sign out error:', e);
                        }
                    },
                },
            ]
        );
    };

    // ── Computed values ──
    const displayName = user?.displayName || 'Usuario';
    const displayEmail = user?.email || '';
    const initials = displayName
        .split(' ')
        .map((w) => w.charAt(0))
        .join('')
        .substring(0, 2)
        .toUpperCase();

    const planLabel = plan === 'pro' ? 'Pro' : plan === 'business' ? 'Business' : 'Free';
    const planColor = plan === 'pro' ? Colors.primary : plan === 'business' ? Colors.secondary : Colors.textMuted;

    const proactivityLevels = ['Bajo', 'Medio', 'Alto'];

    if (loading) {
        return (
            <SafeAreaView style={[styles.container, styles.centered]}>
                <ActivityIndicator color={Colors.primary} size="large" />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Configuración</Text>
                {saving && (
                    <View style={styles.savingBadge}>
                        <ActivityIndicator color={Colors.primary} size="small" />
                        <Text style={styles.savingText}>Guardando...</Text>
                    </View>
                )}
            </View>

            <ScrollView
                style={styles.scrollView}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                {/* ── Profile Card ── */}
                <View style={styles.profileCard}>
                    <View style={[styles.profileAvatar, { backgroundColor: prefs.color_tema }]}>
                        <Text style={styles.profileAvatarText}>{initials}</Text>
                    </View>
                    <View style={styles.profileInfo}>
                        <Text style={styles.profileName}>{displayName}</Text>
                        <Text style={styles.profileEmail}>{displayEmail}</Text>
                    </View>
                    <View style={[styles.planBadge, { backgroundColor: planColor }]}>
                        <Text style={styles.planBadgeText}>{planLabel}</Text>
                    </View>
                </View>

                {/* ── Appearance ── */}
                <SettingsGroup title="APARIENCIA">
                    <SettingsRow
                        icon="🎨"
                        label="Tema"
                        rightComponent={
                            <View style={styles.themeToggle}>
                                <Text style={styles.rowValue}>Oscuro</Text>
                                <Switch
                                    value={true}
                                    onValueChange={() => Alert.alert('Próximamente', 'El modo claro estará disponible pronto.')}
                                    trackColor={{ false: Colors.surfaceLight, true: Colors.primary }}
                                    thumbColor={Colors.textPrimary}
                                />
                            </View>
                        }
                    />
                    <SettingsRow
                        icon="🔮"
                        label="Color de acento"
                        isLast
                        rightComponent={
                            <View style={styles.colorPicker}>
                                {ACCENT_COLORS.map((color) => (
                                    <TouchableOpacity
                                        key={color}
                                        style={[
                                            styles.colorCircle,
                                            { backgroundColor: color },
                                            prefs.color_tema === color && styles.colorCircleActive,
                                        ]}
                                        onPress={() => savePrefs({ color_tema: color })}
                                    />
                                ))}
                            </View>
                        }
                    />
                </SettingsGroup>

                {/* ── Integrations ── */}
                <SettingsGroup title="INTEGRACIONES">
                    <SettingsRow
                        icon="📅"
                        label="Google Calendar"
                        rightComponent={
                            <TouchableOpacity
                                style={[
                                    styles.connectBadge,
                                    prefs.integraciones.google_cal && styles.connectedBadge,
                                ]}
                                onPress={() =>
                                    savePrefs({
                                        integraciones: {
                                            ...prefs.integraciones,
                                            google_cal: !prefs.integraciones.google_cal,
                                        },
                                    })
                                }
                            >
                                <Text
                                    style={[
                                        styles.connectText,
                                        prefs.integraciones.google_cal && styles.connectedText,
                                    ]}
                                >
                                    {prefs.integraciones.google_cal ? '✅ Conectado' : 'Vincular'}
                                </Text>
                            </TouchableOpacity>
                        }
                    />
                    <SettingsRow
                        icon="📧"
                        label="Outlook Calendar"
                        rightComponent={
                            <TouchableOpacity
                                style={[
                                    styles.connectBadge,
                                    prefs.integraciones.outlook && styles.connectedBadge,
                                ]}
                                onPress={() =>
                                    savePrefs({
                                        integraciones: {
                                            ...prefs.integraciones,
                                            outlook: !prefs.integraciones.outlook,
                                        },
                                    })
                                }
                            >
                                <Text
                                    style={[
                                        styles.connectText,
                                        prefs.integraciones.outlook && styles.connectedText,
                                    ]}
                                >
                                    {prefs.integraciones.outlook ? '✅ Conectado' : 'Vincular'}
                                </Text>
                            </TouchableOpacity>
                        }
                    />
                    <SettingsRow
                        icon="☁️"
                        label="Google Drive"
                        isLast
                        rightComponent={
                            <TouchableOpacity style={styles.connectBadge}>
                                <Text style={styles.connectText}>Vincular</Text>
                            </TouchableOpacity>
                        }
                    />
                </SettingsGroup>

                {/* ── AI Assistant ── */}
                <SettingsGroup title="ASISTENTE IA">
                    <SettingsRow
                        icon="🧠"
                        label="Proactividad"
                        rightComponent={
                            <View style={styles.segmentedControl}>
                                {proactivityLevels.map((level) => (
                                    <TouchableOpacity
                                        key={level}
                                        style={[
                                            styles.segment,
                                            prefs.nivel_proactividad === level.toLowerCase() && styles.segmentActive,
                                        ]}
                                        onPress={() => savePrefs({ nivel_proactividad: level.toLowerCase() })}
                                    >
                                        <Text
                                            style={[
                                                styles.segmentText,
                                                prefs.nivel_proactividad === level.toLowerCase() &&
                                                styles.segmentTextActive,
                                            ]}
                                        >
                                            {level}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        }
                    />
                    <SettingsRow
                        icon="🔔"
                        label="Notificaciones"
                        rightComponent={
                            <Switch
                                value={prefs.notificaciones}
                                onValueChange={(v) => savePrefs({ notificaciones: v })}
                                trackColor={{ false: Colors.surfaceLight, true: Colors.primary }}
                                thumbColor={Colors.textPrimary}
                            />
                        }
                    />
                    <SettingsRow
                        icon="⏰"
                        label="Resumen diario"
                        value={prefs.hora_resumen}
                        isLast
                    />
                </SettingsGroup>

                {/* ── Account ── */}
                <SettingsGroup title="CUENTA">
                    <SettingsRow
                        icon="💎"
                        label="Plan actual"
                        value={`${planLabel}${plan === 'pro' ? ' — $9.99/mes' : ''}`}
                    />
                    <SettingsRow icon="🌐" label="Idioma" value="Español" />
                    <SettingsRow icon="📄" label="Términos y privacidad" onPress={() => { }} />
                    <SettingsRow icon="❓" label="Centro de ayuda" onPress={() => { }} />
                    <SettingsRow
                        icon="🚪"
                        label="Cerrar sesión"
                        danger
                        isLast
                        onPress={handleSignOut}
                    />
                </SettingsGroup>

                {/* ── App info ── */}
                <View style={styles.footerInfo}>
                    <Text style={styles.footerVersion}>AgentFlow v1.0.0</Text>
                    <Text style={styles.footerCopy}>
                        Hecho con 🧠 & ☕ por tu equipo
                    </Text>
                </View>
            </ScrollView>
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
    centered: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    // ── Header ──
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: Spacing.xl,
        paddingTop: Spacing.lg,
        paddingBottom: Spacing.md,
    },
    headerTitle: {
        fontSize: FontSize.xxl,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    savingBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs,
        backgroundColor: Colors.surface,
        paddingHorizontal: Spacing.md,
        paddingVertical: Spacing.xs,
        borderRadius: BorderRadius.full,
    },
    savingText: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
    },
    // ── Scroll ──
    scrollView: {
        flex: 1,
    },
    scrollContent: {
        paddingHorizontal: Spacing.xl,
        paddingBottom: 100,
    },
    // ── Profile Card ──
    profileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        padding: Spacing.lg,
        marginBottom: Spacing.xxl,
    },
    profileAvatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: Spacing.md,
    },
    profileAvatarText: {
        fontSize: FontSize.xl,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    profileInfo: {
        flex: 1,
    },
    profileName: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textPrimary,
    },
    profileEmail: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        marginTop: 2,
    },
    planBadge: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 5,
        borderRadius: BorderRadius.full,
    },
    planBadgeText: {
        fontSize: FontSize.xs,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
    // ── Groups ──
    group: {
        marginBottom: Spacing.xxl,
    },
    groupTitle: {
        fontSize: FontSize.xs,
        fontWeight: '700',
        color: Colors.textMuted,
        letterSpacing: 1.5,
        marginBottom: Spacing.sm,
    },
    groupContent: {
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        overflow: 'hidden',
    },
    // ── Rows ──
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: Spacing.lg,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: Colors.border,
    },
    rowLast: {
        borderBottomWidth: 0,
    },
    rowLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
    },
    rowRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs,
    },
    rowIcon: {
        fontSize: 18,
    },
    rowLabel: {
        fontSize: FontSize.md,
        color: Colors.textPrimary,
        fontWeight: '500',
    },
    rowLabelDanger: {
        color: Colors.danger,
    },
    rowValue: {
        fontSize: FontSize.md,
        color: Colors.textMuted,
    },
    chevron: {
        fontSize: 20,
        color: Colors.textMuted,
        marginLeft: 2,
    },
    // ── Theme toggle ──
    themeToggle: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    // ── Color picker ──
    colorPicker: {
        flexDirection: 'row',
        gap: Spacing.sm,
    },
    colorCircle: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: 'transparent',
    },
    colorCircleActive: {
        borderColor: Colors.textPrimary,
        transform: [{ scale: 1.15 }],
    },
    // ── Connect badge ──
    connectBadge: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 5,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        borderColor: Colors.secondary,
    },
    connectedBadge: {
        borderColor: Colors.success,
        backgroundColor: 'rgba(46, 213, 115, 0.1)',
    },
    connectText: {
        fontSize: FontSize.sm,
        color: Colors.secondary,
        fontWeight: '500',
    },
    connectedText: {
        color: Colors.success,
    },
    // ── Segmented control ──
    segmentedControl: {
        flexDirection: 'row',
        backgroundColor: Colors.surfaceLight,
        borderRadius: BorderRadius.lg,
        padding: 2,
    },
    segment: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 6,
        borderRadius: BorderRadius.md,
    },
    segmentActive: {
        backgroundColor: Colors.primary,
    },
    segmentText: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '500',
    },
    segmentTextActive: {
        color: Colors.textPrimary,
    },
    // ── Footer ──
    footerInfo: {
        alignItems: 'center',
        paddingVertical: Spacing.xl,
        gap: 4,
    },
    footerVersion: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '600',
    },
    footerCopy: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
    },
});
