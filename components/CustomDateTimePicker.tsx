import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Modal,
    TouchableOpacity,
    Pressable,
    ScrollView,
} from 'react-native';
import { Colors, BorderRadius, Spacing, FontSize } from '@/constants/Colors';

type CustomDateTimePickerProps = {
    visible: boolean;
    mode: 'date' | 'time';
    currentValue: string; // 'YYYY-MM-DD' or 'HH:MM'
    onConfirm: (val: string) => void;
    onCancel: () => void;
};

const _months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const _daysOfWeek = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function CustomDateTimePicker({ visible, mode, currentValue, onConfirm, onCancel }: CustomDateTimePickerProps) {
    // --- Date State ---
    const [selectedDate, setSelectedDate] = useState(new Date());
    const [currentMonth, setCurrentMonth] = useState(new Date());

    // --- Time State ---
    const [selectedHour, setSelectedHour] = useState(12);
    const [selectedMinute, setSelectedMinute] = useState(0);
    const [isPM, setIsPM] = useState(false);

    useEffect(() => {
        if (visible) {
            if (mode === 'date' && currentValue) {
                const parts = currentValue.split('-');
                if (parts.length === 3) {
                    const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                    setSelectedDate(d);
                    setCurrentMonth(new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1));
                }
            } else if (mode === 'time' && currentValue) {
                const parts = currentValue.split(':');
                if (parts.length === 2) {
                    let h = parseInt(parts[0]);
                    const m = parseInt(parts[1]);
                    if (h >= 12) {
                        setIsPM(true);
                        if (h > 12) h -= 12;
                    } else {
                        setIsPM(false);
                        if (h === 0) h = 12;
                    }
                    setSelectedHour(h);
                    setSelectedMinute(m);
                }
            }
        }
    }, [visible, mode, currentValue]);

    const handleConfirm = () => {
        if (mode === 'date') {
            const y = selectedDate.getFullYear();
            const m = (selectedDate.getMonth() + 1).toString().padStart(2, '0');
            const d = selectedDate.getDate().toString().padStart(2, '0');
            onConfirm(`${y}-${m}-${d}`);
        } else {
            let finalH = selectedHour;
            if (isPM && finalH < 12) finalH += 12;
            if (!isPM && finalH === 12) finalH = 0;
            const hStr = finalH.toString().padStart(2, '0');
            const mStr = selectedMinute.toString().padStart(2, '0');
            onConfirm(`${hStr}:${mStr}`);
        }
    };

    // --- Calendar logic ---
    const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
    const getFirstDayOfMonth = (year: number, month: number) => new Date(year, month, 1).getDay();

    const renderCalendar = () => {
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth();
        const daysInMonth = getDaysInMonth(year, month);
        const firstDay = getFirstDayOfMonth(year, month);

        const daysArray = [];
        // empty slots for previous month
        for (let i = 0; i < firstDay; i++) {
            daysArray.push(<View key={`empty-${i}`} style={styles.calendarDayCell} />);
        }
        // actual days
        for (let i = 1; i <= daysInMonth; i++) {
            const isSelected = selectedDate.getFullYear() === year && selectedDate.getMonth() === month && selectedDate.getDate() === i;

            daysArray.push(
                <TouchableOpacity
                    key={`day-${i}`}
                    style={[styles.calendarDayCell, isSelected && styles.calendarDayCellSelected]}
                    onPress={() => setSelectedDate(new Date(year, month, i))}
                >
                    <Text style={[styles.calendarDayText, isSelected && styles.calendarDayTextSelected]}>{i}</Text>
                </TouchableOpacity>
            );
        }

        const prevMonth = () => setCurrentMonth(new Date(year, month - 1, 1));
        const nextMonth = () => setCurrentMonth(new Date(year, month + 1, 1));

        return (
            <View style={styles.calendarContainer}>
                <View style={styles.calendarHeader}>
                    <TouchableOpacity onPress={prevMonth} style={styles.navButton}>
                        <Text style={styles.navButtonText}>◀</Text>
                    </TouchableOpacity>
                    <Text style={styles.monthTitle}>{_months[month]} {year}</Text>
                    <TouchableOpacity onPress={nextMonth} style={styles.navButton}>
                        <Text style={styles.navButtonText}>▶</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.weekRow}>
                    {_daysOfWeek.map(d => (
                        <Text key={d} style={styles.weekDayText}>{d}</Text>
                    ))}
                </View>

                <View style={styles.daysGrid}>
                    {daysArray}
                </View>
            </View>
        );
    };

    // --- Time logic ---
    const renderTimePicker = () => {
        const hours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        const minutes = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

        return (
            <View style={styles.timeContainer}>
                <View style={styles.timeDisplayRow}>
                    <Text style={styles.timeDisplayVal}>
                        {selectedHour.toString().padStart(2, '0')}:{selectedMinute.toString().padStart(2, '0')}
                    </Text>
                    <View style={styles.amPmToggle}>
                        <TouchableOpacity
                            style={[styles.amPmBtn, !isPM && styles.amPmBtnActive]}
                            onPress={() => setIsPM(false)}
                        >
                            <Text style={[styles.amPmText, !isPM && styles.amPmTextActive]}>AM</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.amPmBtn, isPM && styles.amPmBtnActive]}
                            onPress={() => setIsPM(true)}
                        >
                            <Text style={[styles.amPmText, isPM && styles.amPmTextActive]}>PM</Text>
                        </TouchableOpacity>
                    </View>
                </View>

                <Text style={styles.sectionLabel}>Hora</Text>
                <View style={styles.timeGrid}>
                    {hours.map(h => {
                        const isSelected = selectedHour === h;
                        return (
                            <TouchableOpacity
                                key={`h-${h}`}
                                style={[styles.timeSlot, isSelected && styles.timeSlotSelected]}
                                onPress={() => setSelectedHour(h)}
                            >
                                <Text style={[styles.timeSlotText, isSelected && styles.timeSlotTextSelected]}>{h}</Text>
                            </TouchableOpacity>
                        )
                    })}
                </View>

                <Text style={styles.sectionLabel}>Minutos</Text>
                <View style={styles.timeGrid}>
                    {minutes.map(m => {
                        const isSelected = selectedMinute === m;
                        return (
                            <TouchableOpacity
                                key={`m-${m}`}
                                style={[styles.timeSlot, isSelected && styles.timeSlotSelected]}
                                onPress={() => setSelectedMinute(m)}
                            >
                                <Text style={[styles.timeSlotText, isSelected && styles.timeSlotTextSelected]}>
                                    {m.toString().padStart(2, '0')}
                                </Text>
                            </TouchableOpacity>
                        )
                    })}
                </View>
            </View>
        );
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onCancel}
        >
            <View style={styles.overlay}>
                <Pressable style={styles.overlayPressable} onPress={onCancel} />
                <View style={styles.content}>
                    <Text style={styles.modalTitle}>
                        {mode === 'date' ? 'Seleccionar Fecha 📅' : 'Seleccionar Hora 🕐'}
                    </Text>

                    {mode === 'date' ? renderCalendar() : renderTimePicker()}

                    <View style={styles.actions}>
                        <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
                            <Text style={styles.cancelBtnText}>Cancelar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirm}>
                            <Text style={styles.confirmBtnText}>Confirmar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.7)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: Spacing.xl,
    },
    overlayPressable: {
        ...StyleSheet.absoluteFillObject,
    },
    content: {
        width: '100%',
        maxWidth: 400,
        backgroundColor: Colors.surface,
        borderRadius: BorderRadius.xl,
        padding: Spacing.xl,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 10,
    },
    modalTitle: {
        fontSize: FontSize.xl,
        fontWeight: '700',
        color: Colors.textPrimary,
        textAlign: 'center',
        marginBottom: Spacing.xl,
    },

    // --- CALENDAR ---
    calendarContainer: {
        width: '100%',
    },
    calendarHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: Spacing.lg,
    },
    navButton: {
        width: 40,
        height: 40,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: Colors.surfaceLight,
        borderRadius: 20,
    },
    navButtonText: {
        color: Colors.primaryLight,
        fontSize: FontSize.lg,
    },
    monthTitle: {
        fontSize: FontSize.lg,
        fontWeight: '600',
        color: Colors.textPrimary,
    },
    weekRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: Spacing.sm,
    },
    weekDayText: {
        width: `${100 / 7}%`,
        textAlign: 'center',
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '600',
    },
    daysGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    calendarDayCell: {
        width: `${100 / 7}%`,
        aspectRatio: 1,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 100,
        marginVertical: 2,
    },
    calendarDayCellSelected: {
        backgroundColor: Colors.primary,
    },
    calendarDayText: {
        fontSize: FontSize.md,
        color: Colors.textPrimary,
    },
    calendarDayTextSelected: {
        color: 'white',
        fontWeight: '700',
    },

    // --- TIME POCKER ---
    timeContainer: {
        width: '100%',
    },
    timeDisplayRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: Spacing.xl,
        gap: Spacing.lg,
    },
    timeDisplayVal: {
        fontSize: 48,
        fontWeight: '800',
        color: Colors.primaryLight,
        letterSpacing: 2,
    },
    amPmToggle: {
        flexDirection: 'column',
        backgroundColor: Colors.background,
        borderRadius: BorderRadius.md,
        overflow: 'hidden',
    },
    amPmBtn: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
    },
    amPmBtnActive: {
        backgroundColor: Colors.primary,
    },
    amPmText: {
        fontSize: FontSize.sm,
        color: Colors.textMuted,
        fontWeight: '700',
    },
    amPmTextActive: {
        color: 'white',
    },
    sectionLabel: {
        fontSize: FontSize.md,
        fontWeight: '600',
        color: Colors.textMuted,
        marginBottom: Spacing.sm,
        marginTop: Spacing.sm,
    },
    timeGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: Spacing.md,
        justifyContent: 'center',
    },
    timeSlot: {
        width: '15%',
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Colors.background,
        borderRadius: BorderRadius.md,
        borderWidth: 1,
        borderColor: Colors.border,
    },
    timeSlotSelected: {
        backgroundColor: 'rgba(108, 92, 231, 0.2)',
        borderColor: Colors.primary,
    },
    timeSlotText: {
        fontSize: FontSize.md,
        color: Colors.textSecondary,
        fontWeight: '600',
    },
    timeSlotTextSelected: {
        color: Colors.primaryLight,
        fontWeight: '800',
    },

    // --- ACTIONS ---
    actions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: Spacing.xl,
        gap: Spacing.md,
    },
    cancelBtn: {
        flex: 1,
        paddingVertical: 16,
        backgroundColor: Colors.background,
        borderRadius: BorderRadius.xl,
        alignItems: 'center',
    },
    cancelBtnText: {
        color: Colors.textSecondary,
        fontSize: FontSize.md,
        fontWeight: '600',
    },
    confirmBtn: {
        flex: 1,
        paddingVertical: 16,
        backgroundColor: Colors.primary,
        borderRadius: BorderRadius.xl,
        alignItems: 'center',
        shadowColor: Colors.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
        elevation: 5,
    },
    confirmBtnText: {
        color: 'white',
        fontSize: FontSize.md,
        fontWeight: '700',
    },
});
