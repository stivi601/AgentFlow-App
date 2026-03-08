import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ActivityIndicator,
    Animated,
    Dimensions,
    Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';

const { width, height } = Dimensions.get('window');

export default function LoginScreen() {
    const { signInWithGoogle } = useAuth();
    const [loading, setLoading] = useState(false);

    const handleGoogleSignIn = async () => {
        setLoading(true);
        try {
            await signInWithGoogle();
        } catch (error: any) {
            console.error('Sign in error:', error);
            Alert.alert(
                'Error al iniciar sesión',
                error.message || 'Ocurrió un error. Inténtalo de nuevo.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar style="light" />

            {/* Background decoration */}
            <View style={styles.bgGlow1} />
            <View style={styles.bgGlow2} />

            {/* Top spacer */}
            <View style={styles.topSection}>
                {/* Logo / Brand */}
                <View style={styles.logoContainer}>
                    <View style={styles.logoCircle}>
                        <Text style={styles.logoEmoji}>🧠</Text>
                    </View>
                    <Text style={styles.brandName}>AgentFlow</Text>
                    <Text style={styles.brandTagline}>Tu Agente Ejecutivo con IA</Text>
                </View>

                {/* Feature pills */}
                <View style={styles.featureList}>
                    <FeaturePill icon="🎙️" text="Graba reuniones y extrae tareas" />
                    <FeaturePill icon="📋" text="Organiza tu día con inteligencia" />
                    <FeaturePill icon="🗓️" text="Agenda eventos con tu voz" />
                    <FeaturePill icon="⚡" text="Recordatorios proactivos" />
                </View>
            </View>

            {/* Bottom section: Auth buttons */}
            <View style={styles.bottomSection}>
                {/* Google Sign In */}
                <TouchableOpacity
                    style={styles.googleButton}
                    onPress={handleGoogleSignIn}
                    disabled={loading}
                    activeOpacity={0.85}
                >
                    {loading ? (
                        <ActivityIndicator color={Colors.textInverse} size="small" />
                    ) : (
                        <>
                            <Text style={styles.googleIcon}>G</Text>
                            <Text style={styles.googleText}>Continuar con Google</Text>
                        </>
                    )}
                </TouchableOpacity>

                {/* Microsoft Sign In (placeholder) */}
                <TouchableOpacity
                    style={styles.microsoftButton}
                    onPress={() => Alert.alert('Próximamente', 'La autenticación con Microsoft estará disponible pronto.')}
                    activeOpacity={0.85}
                >
                    <Text style={styles.msIcon}>⊞</Text>
                    <Text style={styles.msText}>Continuar con Microsoft</Text>
                </TouchableOpacity>

                {/* Terms */}
                <Text style={styles.terms}>
                    Al continuar, aceptas nuestros{' '}
                    <Text style={styles.termsLink}>Términos de Servicio</Text>
                    {' '}y{' '}
                    <Text style={styles.termsLink}>Política de Privacidad</Text>
                </Text>
            </View>
        </SafeAreaView>
    );
}

// ────────────────────────────────────────────────────────
// Sub-component
// ────────────────────────────────────────────────────────

function FeaturePill({ icon, text }: { icon: string; text: string }) {
    return (
        <View style={styles.featurePill}>
            <Text style={styles.featurePillIcon}>{icon}</Text>
            <Text style={styles.featurePillText}>{text}</Text>
        </View>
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
    // ── Background glows ──
    bgGlow1: {
        position: 'absolute',
        top: -80,
        right: -60,
        width: 260,
        height: 260,
        borderRadius: 130,
        backgroundColor: 'rgba(108, 92, 231, 0.15)',
    },
    bgGlow2: {
        position: 'absolute',
        bottom: 120,
        left: -100,
        width: 300,
        height: 300,
        borderRadius: 150,
        backgroundColor: 'rgba(0, 210, 255, 0.08)',
    },
    // ── Top ──
    topSection: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: Spacing.xxxl,
    },
    logoContainer: {
        alignItems: 'center',
        marginBottom: Spacing.huge,
    },
    logoCircle: {
        width: 88,
        height: 88,
        borderRadius: 44,
        backgroundColor: Colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: Spacing.lg,
        borderWidth: 2,
        borderColor: Colors.primary,
        shadowColor: Colors.primary,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.4,
        shadowRadius: 20,
        elevation: 10,
    },
    logoEmoji: {
        fontSize: 40,
    },
    brandName: {
        fontSize: 36,
        fontWeight: '800',
        color: Colors.textPrimary,
        letterSpacing: -1,
    },
    brandTagline: {
        fontSize: FontSize.lg,
        color: Colors.textSecondary,
        marginTop: Spacing.xs,
        fontWeight: '400',
    },
    // ── Feature pills ──
    featureList: {
        width: '100%',
        gap: Spacing.sm,
    },
    featurePill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        paddingHorizontal: Spacing.lg,
        paddingVertical: Spacing.md,
        gap: Spacing.md,
    },
    featurePillIcon: {
        fontSize: 20,
    },
    featurePillText: {
        fontSize: FontSize.md,
        color: Colors.textSecondary,
        fontWeight: '500',
        flex: 1,
    },
    // ── Bottom ──
    bottomSection: {
        paddingHorizontal: Spacing.xxxl,
        paddingBottom: Spacing.xxxl,
        gap: Spacing.md,
    },
    // ── Google button ──
    googleButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Colors.textPrimary,
        borderRadius: BorderRadius.xl,
        paddingVertical: 16,
        gap: Spacing.md,
        shadowColor: '#FFFFFF',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 8,
        elevation: 4,
    },
    googleIcon: {
        fontSize: 22,
        fontWeight: '700',
        color: '#4285F4',
    },
    googleText: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textInverse,
    },
    // ── Microsoft button ──
    microsoftButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        borderRadius: BorderRadius.xl,
        paddingVertical: 16,
        gap: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    msIcon: {
        fontSize: 20,
        color: Colors.textSecondary,
    },
    msText: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textSecondary,
    },
    // ── Terms ──
    terms: {
        fontSize: FontSize.xs,
        color: Colors.textMuted,
        textAlign: 'center',
        lineHeight: 16,
        marginTop: Spacing.sm,
    },
    termsLink: {
        color: Colors.primaryLight,
    },
});
