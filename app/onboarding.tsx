import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
    Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/config/firebase';
import { doc, updateDoc } from 'firebase/firestore';

const TONE_OPTIONS = [
    { id: 'directo', label: 'Directo', emoji: '🎯', desc: 'Sin rodeos, al punto' },
    { id: 'amigable', label: 'Amigable', emoji: '😊', desc: 'Cercano y motivador' },
    { id: 'profesional', label: 'Profesional', emoji: '👔', desc: 'Formal y estructurado' },
    { id: 'coach', label: 'Coach', emoji: '🔥', desc: 'Empuja a la acción' },
];

const RETO_SUGGESTIONS = [
    'Organizar mis reuniones y darles seguimiento',
    'No olvidar pendientes importantes',
    'Gestionar mi tiempo de forma efectiva',
    'Delegar y dar seguimiento a mi equipo',
];

export default function OnboardingScreen() {
    const { user } = useAuth();

    const [step, setStep] = useState(0);
    const [profesion, setProfesion] = useState('');
    const [reto, setReto] = useState('');
    const [tono, setTono] = useState('');
    const [saving, setSaving] = useState(false);

    const firstName = user?.displayName?.split(' ')[0] || 'ahí';

    const canContinue = () => {
        if (step === 0) return profesion.trim().length > 2;
        if (step === 1) return reto.trim().length > 5;
        if (step === 2) return tono.length > 0;
        return false;
    };

    const handleNext = async () => {
        if (step < 2) {
            setStep(step + 1);
            return;
        }

        // Final step — save to Firestore
        if (!user) return;
        setSaving(true);
        try {
            const userRef = doc(db, 'users', user.uid);
            await updateDoc(userRef, {
                profesion,
                reto_principal: reto,
                tono_ia: tono,
                onboarding_completado: true,
                'preferencias_asistente.tono_ia': tono,
            });
            // The RootNavigator's onSnapshot listener will detect
            // onboarding_completado=true and automatically show the tabs
        } catch (e) {
            console.error('Onboarding save error:', e);
            Alert.alert('Error', 'No se pudo guardar. Inténtalo de nuevo.');
            setSaving(false);
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            {/* Background decoration */}
            <View style={styles.bgGlow} />

            <KeyboardAvoidingView
                style={styles.keyboardView}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                {/* Progress bar */}
                <View style={styles.progressRow}>
                    {[0, 1, 2].map((i) => (
                        <View
                            key={i}
                            style={[
                                styles.progressDot,
                                i <= step && styles.progressDotActive,
                            ]}
                        />
                    ))}
                </View>

                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                >
                    {/* ── Step 0: Profession ── */}
                    {step === 0 && (
                        <View style={styles.stepContent}>
                            <Text style={styles.stepEmoji}>💼</Text>
                            <Text style={styles.stepTitle}>
                                ¿A qué te dedicas, {firstName}?
                            </Text>
                            <Text style={styles.stepSubtitle}>
                                Así podré entender mejor tu contexto y prioridades
                            </Text>
                            <TextInput
                                style={styles.textInput}
                                placeholder="Ej: Director de Marketing, Emprendedor, Ingeniero..."
                                placeholderTextColor={Colors.textMuted}
                                value={profesion}
                                onChangeText={setProfesion}
                                autoFocus
                                returnKeyType="next"
                                onSubmitEditing={() => canContinue() && handleNext()}
                            />
                        </View>
                    )}

                    {/* ── Step 1: Main challenge ── */}
                    {step === 1 && (
                        <View style={styles.stepContent}>
                            <Text style={styles.stepEmoji}>🎯</Text>
                            <Text style={styles.stepTitle}>
                                ¿Cuál es tu mayor reto?
                            </Text>
                            <Text style={styles.stepSubtitle}>
                                Lo que más te quita tiempo o te genera fricción
                            </Text>
                            <TextInput
                                style={[styles.textInput, styles.textInputMultiline]}
                                placeholder="Describe tu reto principal..."
                                placeholderTextColor={Colors.textMuted}
                                value={reto}
                                onChangeText={setReto}
                                multiline
                                numberOfLines={3}
                                autoFocus
                            />
                            {/* Quick suggestions */}
                            <View style={styles.suggestionsContainer}>
                                <Text style={styles.suggestionsLabel}>Sugerencias:</Text>
                                {RETO_SUGGESTIONS.map((s, i) => (
                                    <TouchableOpacity
                                        key={i}
                                        style={[
                                            styles.suggestionPill,
                                            reto === s && styles.suggestionPillActive,
                                        ]}
                                        onPress={() => setReto(s)}
                                    >
                                        <Text
                                            style={[
                                                styles.suggestionText,
                                                reto === s && styles.suggestionTextActive,
                                            ]}
                                        >
                                            {s}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                    )}

                    {/* ── Step 2: Tone ── */}
                    {step === 2 && (
                        <View style={styles.stepContent}>
                            <Text style={styles.stepEmoji}>🗣️</Text>
                            <Text style={styles.stepTitle}>
                                ¿Cómo prefieres que te hable?
                            </Text>
                            <Text style={styles.stepSubtitle}>
                                Elegiré mi estilo de comunicación según tu preferencia
                            </Text>
                            <View style={styles.toneGrid}>
                                {TONE_OPTIONS.map((opt) => (
                                    <TouchableOpacity
                                        key={opt.id}
                                        style={[
                                            styles.toneCard,
                                            tono === opt.id && styles.toneCardActive,
                                        ]}
                                        onPress={() => setTono(opt.id)}
                                        activeOpacity={0.8}
                                    >
                                        <Text style={styles.toneEmoji}>{opt.emoji}</Text>
                                        <Text
                                            style={[
                                                styles.toneLabel,
                                                tono === opt.id && styles.toneLabelActive,
                                            ]}
                                        >
                                            {opt.label}
                                        </Text>
                                        <Text style={styles.toneDesc}>{opt.desc}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                    )}
                </ScrollView>

                {/* Bottom button */}
                <View style={styles.bottomBar}>
                    {step > 0 && (
                        <TouchableOpacity
                            style={styles.backButton}
                            onPress={() => setStep(step - 1)}
                        >
                            <Text style={styles.backText}>‹ Atrás</Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        style={[
                            styles.nextButton,
                            !canContinue() && styles.nextButtonDisabled,
                        ]}
                        onPress={handleNext}
                        disabled={!canContinue() || saving}
                        activeOpacity={0.85}
                    >
                        {saving ? (
                            <ActivityIndicator color={Colors.textPrimary} size="small" />
                        ) : (
                            <Text style={styles.nextText}>
                                {step === 2 ? '¡Empezar! 🚀' : 'Siguiente'}
                            </Text>
                        )}
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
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
    bgGlow: {
        position: 'absolute',
        top: -40,
        left: -40,
        width: 220,
        height: 220,
        borderRadius: 110,
        backgroundColor: 'rgba(108, 92, 231, 0.12)',
    },
    keyboardView: {
        flex: 1,
    },
    // ── Progress ──
    progressRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: Spacing.sm,
        paddingTop: Spacing.xl,
        paddingBottom: Spacing.md,
    },
    progressDot: {
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: Colors.surfaceLight,
    },
    progressDotActive: {
        backgroundColor: Colors.primary,
    },
    // ── Scroll Content ──
    scrollContent: {
        flexGrow: 1,
        paddingHorizontal: Spacing.xxl,
    },
    stepContent: {
        flex: 1,
        paddingTop: Spacing.huge,
    },
    stepEmoji: {
        fontSize: 48,
        marginBottom: Spacing.lg,
    },
    stepTitle: {
        fontSize: FontSize.xxl,
        fontWeight: '700',
        color: Colors.textPrimary,
        marginBottom: Spacing.sm,
    },
    stepSubtitle: {
        fontSize: FontSize.md,
        color: Colors.textSecondary,
        marginBottom: Spacing.xxl,
        lineHeight: 20,
    },
    // ── Text Input ──
    textInput: {
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        paddingHorizontal: Spacing.lg,
        paddingVertical: 16,
        fontSize: FontSize.lg,
        color: Colors.textPrimary,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    textInputMultiline: {
        height: 100,
        textAlignVertical: 'top',
        paddingTop: 16,
    },
    // ── Suggestions ──
    suggestionsContainer: {
        marginTop: Spacing.xl,
        gap: Spacing.sm,
    },
    suggestionsLabel: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '600',
        marginBottom: Spacing.xs,
    },
    suggestionPill: {
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.lg,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    suggestionPillActive: {
        borderColor: Colors.primary,
        backgroundColor: 'rgba(108, 92, 231, 0.1)',
    },
    suggestionText: {
        fontSize: FontSize.md,
        color: Colors.textSecondary,
    },
    suggestionTextActive: {
        color: Colors.primaryLight,
    },
    // ── Tone Grid ──
    toneGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.md,
    },
    toneCard: {
        width: '47%',
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        padding: Spacing.lg,
        alignItems: 'center',
        gap: Spacing.xs,
        borderWidth: 1.5,
        borderColor: Colors.border,
    },
    toneCardActive: {
        borderColor: Colors.primary,
        backgroundColor: 'rgba(108, 92, 231, 0.1)',
    },
    toneEmoji: {
        fontSize: 30,
        marginBottom: Spacing.xs,
    },
    toneLabel: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    toneLabelActive: {
        color: Colors.textPrimary,
    },
    toneDesc: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        textAlign: 'center',
    },
    // ── Bottom ──
    bottomBar: {
        flexDirection: 'row',
        paddingHorizontal: Spacing.xxl,
        paddingVertical: Spacing.lg,
        gap: Spacing.md,
    },
    backButton: {
        paddingVertical: 16,
        paddingHorizontal: Spacing.xl,
        borderRadius: BorderRadius.xl,
        backgroundColor: Colors.surface,
        justifyContent: 'center',
    },
    backText: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    nextButton: {
        flex: 1,
        paddingVertical: 16,
        borderRadius: BorderRadius.xl,
        backgroundColor: Colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: Colors.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 4,
    },
    nextButtonDisabled: {
        backgroundColor: Colors.surfaceLight,
        shadowOpacity: 0,
        elevation: 0,
    },
    nextText: {
        fontSize: FontSize.lg,
        fontWeight: '700',
        color: Colors.textPrimary,
    },
});
