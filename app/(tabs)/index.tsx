import React, { useState, useCallback, useRef, useEffect, createElement } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Animated,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomDateTimePicker } from '@/components/CustomDateTimePicker';
import { Audio } from 'expo-av';
import { Colors, Spacing, FontSize, BorderRadius } from '@/constants/Colors';
import { db, auth, storage } from '@/config/firebase';
import { collection, query, where, onSnapshot, orderBy, doc, updateDoc, deleteDoc, addDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytesResumable } from 'firebase/storage';
import { DailyBriefing } from '@/components/DailyBriefing';
import { useBranches } from '@/contexts/BranchContext';
import { useTimeTracking } from '@/contexts/TimeTrackingContext';

// No mock data needed

function getLocalYYYYMMDD(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatHourString(timeStr: string | undefined | null): string {
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return timeStr || '';
  const [h, min] = timeStr.split(':');
  const d = new Date();
  d.setHours(Number(h), Number(min), 0, 0);
  return d.toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getImportanceIcon(importancia: string) {
  switch (importancia) {
    case 'urgente':
      return '🔴';
    case 'alta':
      return '🔥';
    case 'media':
      return '🟡';
    case 'baja':
      return '—';
    default:
      return '—';
  }
}

function getImportanceColor(importancia: string) {
  switch (importancia) {
    case 'urgente':
      return Colors.importanceUrgent;
    case 'alta':
      return Colors.importanceHigh;
    case 'media':
      return Colors.importanceMedium;
    case 'baja':
      return Colors.importanceLow;
    default:
      return Colors.textMuted;
  }
}

interface TaskCardProps {
  titulo: string;
  hora_limite: string;
  importancia: string;
  completada?: boolean;
  isOverdue?: boolean;
  overdueDays?: number;
  hasSubtasks?: boolean;
  subtaskCount?: number;
  isDecomposing?: boolean;
  estimatedMin?: number;
  aiSuggestion?: string | null;
  onToggle?: () => void;
  onLongPress?: () => void;
  onDecompose?: () => void;
}

function TaskCard({
  titulo,
  hora_limite,
  importancia,
  completada = false,
  isOverdue = false,
  overdueDays,
  hasSubtasks = false,
  subtaskCount = 0,
  isDecomposing = false,
  estimatedMin,
  aiSuggestion,
  onToggle,
  onLongPress,
  onDecompose,
}: TaskCardProps) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.taskCard,
        isOverdue && styles.taskCardOverdue,
        pressed && styles.taskCardPressed,
      ]}
      onPress={onToggle}
      onLongPress={onLongPress}
    >
      <View
        style={[
          styles.taskBorderLeft,
          { backgroundColor: isOverdue ? Colors.danger : getImportanceColor(importancia) },
        ]}
      />
      <View style={styles.checkbox}>
        <View
          style={[
            styles.checkboxInner,
            completada && styles.checkboxChecked,
          ]}
        >
          {completada && <Text style={styles.checkmark}>✓</Text>}
        </View>
      </View>
      <View style={styles.taskContent}>
        <Text
          style={[
            styles.taskTitle,
            completada && styles.taskTitleCompleted,
          ]}
          numberOfLines={1}
        >
          {titulo}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text style={styles.taskTime}>
            {isOverdue
              ? `Vencida hace ${overdueDays} día${overdueDays !== 1 ? 's' : ''}`
              : formatHourString(hora_limite)}
          </Text>
          {estimatedMin && estimatedMin > 0 && (
            <Text style={styles.estimateBadge}>⏱ {estimatedMin}min</Text>
          )}
          {hasSubtasks && (
            <Text style={styles.subtaskBadge}>🧩 {subtaskCount} sub</Text>
          )}
          {isDecomposing && (
            <Text style={styles.decomposingBadge}>🧠 Procesando...</Text>
          )}
        </View>
        {aiSuggestion && (
          <Text style={styles.aiSuggestionTag} numberOfLines={1}>💡 {aiSuggestion}</Text>
        )}
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={styles.importanceIcon}>
          {getImportanceIcon(importancia)}
        </Text>
        {!completada && !hasSubtasks && !isDecomposing && onDecompose && (
          <TouchableOpacity onPress={onDecompose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={{ fontSize: 14 }}>🧠</Text>
          </TouchableOpacity>
        )}
      </View>
    </Pressable>
  );
}

export default function HoyScreen() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskImportance, setNewTaskImportance] = useState('media');
  const [newTaskDate, setNewTaskDate] = useState('');
  const [newTaskTime, setNewTaskTime] = useState('');
  const [newTaskType, setNewTaskType] = useState<'tarea' | 'evento'>('tarea');
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scaleTextFabAnim = useRef(new Animated.Value(1)).current;

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);

  // Branches & Time Tracking
  const { activeBranch, setActiveBranch } = useBranches();
  const { activeSession: activeTimeSession, isTracking: isTrackingTime, stopTracking: stopTimeTracking } = useTimeTracking();

  // Computed task lists
  const todayStr = getLocalYYYYMMDD();
  const overdueTasks = tasks.filter((t: any) => {
    if (t.completada || !t.fecha_limite) return false;
    return t.fecha_limite < todayStr;
  }).map((t: any) => {
    const daysAgo = Math.floor((new Date().getTime() - new Date(t.fecha_limite).getTime()) / (1000 * 60 * 60 * 24));
    return { ...t, overdueDays: daysAgo };
  });
  const todayTasks = tasks.filter((t: any) => t.fecha_limite === todayStr || (!t.fecha_limite && !t.completada));
  const otherTasks = tasks.filter((t: any) => {
    if (t.completada) return false;
    if (!t.fecha_limite) return false;
    return t.fecha_limite > todayStr;
  });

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

  // Simple local AI parsing for date/time hints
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

    // Build suggestion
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

  const resetModal = () => {
    setNewTaskTitle('');
    setNewTaskImportance('media');
    setNewTaskDate('');
    setNewTaskTime('');
    setNewTaskType('tarea');
    setAiSuggestion(null);
    setEditingTaskId(null);
    setShowDatePicker(false);
    setShowTimePicker(false);
    setShowAddModal(false);
  };

  const openEditModal = (task: any) => {
    setNewTaskTitle(task.titulo);
    setNewTaskType('tarea');
    setNewTaskDate(task.fecha_limite || '');
    setNewTaskTime(task.hora_limite || '');
    setNewTaskImportance(task.importancia || 'media');
    setEditingTaskId(task.id);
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

      // Re-parse title for date/time if user hasn't manually set them
      let finalDate = newTaskDate;
      let finalTime = newTaskTime;
      let finalType = newTaskType;

      if (!editingTaskId) {
        // Only auto-detect on new items (not edits)
        const lower = newTaskTitle.toLowerCase();
        const eventWords = ['junta', 'reunión', 'reunion', 'cita', 'llamada', 'comida', 'cena', 'evento', 'meeting', 'fiesta', 'entrevista'];
        if (eventWords.some(w => lower.includes(w)) && finalType === 'tarea') {
          finalType = 'evento';
        }

        if (!finalDate) {
          const today = new Date();
          const days: Record<string, number> = {
            'domingo': 0, 'lunes': 1, 'martes': 2, 'miércoles': 3, 'miercoles': 3,
            'jueves': 4, 'viernes': 5, 'sábado': 6, 'sabado': 6
          };
          if (lower.includes('hoy')) {
            finalDate = getLocalYYYYMMDD(today);
          } else if (lower.includes('pasado mañana') || lower.includes('pasado manana')) {
            const t = new Date(today); t.setDate(t.getDate() + 2);
            finalDate = getLocalYYYYMMDD(t);
          } else if (lower.includes('mañana') || lower.includes('manana')) {
            const t = new Date(today); t.setDate(t.getDate() + 1);
            finalDate = getLocalYYYYMMDD(t);
          } else {
            for (const [name, dayNum] of Object.entries(days)) {
              if (lower.includes(name)) {
                const curr = today.getDay();
                let diff = dayNum - curr;
                if (diff <= 0) diff += 7;
                const t = new Date(today); t.setDate(today.getDate() + diff);
                finalDate = getLocalYYYYMMDD(t);
                break;
              }
            }
          }
        }

        if (!finalTime) {
          const timePhraseMatch = lower.match(/(?:a las|a la)\s+(\d{1,2})(?:\s*y\s*(\d{1,2})|:\s*(\d{2}))?\s*(de la mañana|de la tarde|de la noche|am|pm)?/);
          if (timePhraseMatch) {
            let h = parseInt(timePhraseMatch[1]);
            const mMatch = timePhraseMatch[2] || timePhraseMatch[3];
            const m = mMatch ? parseInt(mMatch) : 0;
            const modifier = timePhraseMatch[4] || '';
            if (modifier.includes('tarde') || modifier.includes('noche') || modifier === 'pm') {
              if (h < 12) h += 12;
            } else if (modifier.includes('mañana') || modifier === 'am') {
              if (h === 12) h = 0;
            } else if (h >= 1 && h <= 6) {
              h += 12; // Assume PM for small hours without modifier
            }
            finalTime = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
          }
        }
      }

      const baseData = {
        user_id: userId,
        titulo: newTaskTitle.trim(),
        importancia: newTaskImportance,
        origen: 'manual',
        created_at: serverTimestamp(),
      };

      if (finalType === 'evento') {
        if (editingTaskId) {
          await updateDoc(doc(db, 'eventos_calendario', editingTaskId), {
            titulo: newTaskTitle.trim(),
            importancia: newTaskImportance,
            fecha_inicio: finalDate || getLocalYYYYMMDD(),
            hora_inicio: finalTime || '09:00',
          });
        } else {
          // Create calendar event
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
        if (editingTaskId) {
          await updateDoc(doc(db, 'tareas', editingTaskId), {
            titulo: newTaskTitle.trim(),
            importancia: newTaskImportance,
            fecha_limite: finalDate || null,
            hora_limite: finalTime || null,
          });
        } else {
          // Create task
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

      // Save interaction for AI memory (non-critical, don't block on failure)
      try {
        await addDoc(collection(db, 'users', userId, 'interacciones'), {
          tipo: 'texto',
          input_usuario: newTaskTitle.trim(),
          accion_ia: editingTaskId ? `Editó ${finalType}: "${newTaskTitle.trim()}"` : `Creó ${finalType}: "${newTaskTitle.trim()}"`,
          resultado: 'completado',
          created_at: serverTimestamp(),
        });
      } catch (interErr) {
        console.warn('Could not save interaction (non-critical):', interErr);
      }

      resetModal();
    } catch (e) {
      console.error('Error adding/editing task:', e);
      Alert.alert('Error', 'No se pudo guardar. Inténtalo de nuevo.');
    }
  };

  const deleteActiveTask = async () => {
    if (!editingTaskId) return;
    try {
      const colName = newTaskType === 'evento' ? 'eventos_calendario' : 'tareas';
      await deleteDoc(doc(db, colName, editingTaskId));
      resetModal();
    } catch (e) {
      Alert.alert('Error', 'No se pudo borrar la tarea.');
    }
  };


  const today = new Date();
  const formattedDate = today.toLocaleDateString('es-MX', {
    month: 'short',
    day: 'numeric',
  });

  React.useEffect(() => {
    if (!auth.currentUser) return;
    const q = query(
      collection(db, 'tareas'),
      where('user_id', '==', auth.currentUser.uid),
      orderBy('created_at', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setTasks(docs);
    });
    return unsubscribe;
  }, []);

  const toggleTask = useCallback(async (taskId: string) => {
    try {
      const tDoc = tasks.find(t => t.id === taskId);
      if (!tDoc) return;
      const docRef = doc(db, 'tareas', taskId);
      await updateDoc(docRef, { completada: !tDoc.completada });
    } catch (error) {
      console.error('Error toggling task:', error);
    }
  }, [tasks]);

  const decomposeTask = useCallback(async (taskId: string) => {
    Alert.alert(
      '🧠 Descomponer con IA',
      '¿Quieres que la IA divida esta tarea en subtareas accionables?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Descomponer',
          onPress: async () => {
            try {
              const docRef = doc(db, 'tareas', taskId);
              await updateDoc(docRef, { descomponer_ia: true });
            } catch (error) {
              console.error('Error triggering decomposition:', error);
              Alert.alert('Error', 'No se pudo iniciar la descomposición.');
            }
          },
        },
      ]
    );
  }, []);

  const startRecording = async () => {
    try {
      if (recording) {
        try {
          await recording.stopAndUnloadAsync();
        } catch (e) {
          // Ignore
        }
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
      });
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
        () => console.log('Voice instruction uploaded', uri)
      );

    } catch (e) {
      console.error('Failed to stop/upload voice instruction', e);
    }
  };



  const completedCount = tasks.filter((t) => t.completada).length;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Hoy</Text>
          <Text style={styles.headerDate}>{formattedDate}</Text>
        </View>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>SA</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Daily Briefing (replaces old welcome card) */}
        <DailyBriefing />

        {/* Active Branch Indicator */}
        {activeBranch && (
          <View style={[styles.activeBranchBanner, { borderLeftColor: activeBranch.color }]}>
            <Text style={styles.activeBranchText}>
              {activeBranch.emoji} Enfocado en: {activeBranch.nombre}
            </Text>
            <TouchableOpacity onPress={() => setActiveBranch(null)}>
              <Text style={styles.clearBranchText}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Floating Timer Preview */}
        {isTrackingTime && activeTimeSession && (
          <View style={[styles.timerPreview, { borderLeftColor: activeTimeSession.rama_color }]}>
            <Text style={styles.timerPreviewEmoji}>{activeTimeSession.rama_emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.timerPreviewName}>{activeTimeSession.rama_nombre}</Text>
              <Text style={[styles.timerPreviewTime, { color: activeTimeSession.rama_color }]}>
                {Math.floor(activeTimeSession.elapsedSeconds / 60)}:{String(activeTimeSession.elapsedSeconds % 60).padStart(2, '0')}
              </Text>
            </View>
            <TouchableOpacity onPress={() => stopTimeTracking()} style={styles.timerStopMini}>
              <Text style={{ fontSize: 12 }}>⏹</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Progress bar */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressFill,
                { width: `${tasks.length > 0 ? (completedCount / tasks.length) * 100 : 0}%` },
              ]}
            />
          </View>
          <Text style={styles.progressText}>
            {completedCount}/{tasks.length} completadas
          </Text>
        </View>

        {/* Overdue Section */}
        {overdueTasks.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionDot} />
              <Text style={styles.sectionTitleDanger}>Vencidas</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{overdueTasks.length}</Text>
              </View>
            </View>
            {overdueTasks.map((task) => (
              <TaskCard
                key={task.id}
                titulo={task.titulo}
                hora_limite={task.fecha_limite || 'Sin fecha'}
                importancia={task.importancia}
                completada={task.completada}
                isOverdue={true}
                overdueDays={task.overdueDays}
                hasSubtasks={task.tiene_subtareas}
                subtaskCount={task.subtareas_count || 0}
                isDecomposing={task.descomponiendo}
                estimatedMin={task.tiempo_total_estimado_min}
                aiSuggestion={task.sugerencia_ia}
                onToggle={() => toggleTask(task.id)}
                onLongPress={() => openEditModal(task)}
                onDecompose={() => decomposeTask(task.id)}
              />
            ))}
          </View>
        )}

        {/* Today section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Hoy</Text>
          {todayTasks.length > 0 ? todayTasks.map((task) => (
            <TaskCard
              key={task.id}
              titulo={task.titulo}
              hora_limite={task.hora_limite || task.fecha_limite || 'Sin hora'}
              importancia={task.importancia}
              completada={task.completada}
              hasSubtasks={task.tiene_subtareas}
              subtaskCount={task.subtareas_count || 0}
              isDecomposing={task.descomponiendo}
              estimatedMin={task.tiempo_total_estimado_min}
              aiSuggestion={task.sugerencia_ia}
              onToggle={() => toggleTask(task.id)}
              onLongPress={() => openEditModal(task)}
              onDecompose={() => decomposeTask(task.id)}
            />
          )) : (
            <View style={styles.emptyDayCard}>
              <Text style={styles.emptyDayIcon}>✨</Text>
              <Text style={styles.emptyDayText}>No hay tareas para hoy. ¡Buen momento para planificar!</Text>
            </View>
          )}
        </View>

        {/* Other pending tasks */}
        {otherTasks.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Otras pendientes</Text>
            {otherTasks.map((task) => (
              <TaskCard
                key={task.id}
                titulo={task.titulo}
                hora_limite={task.fecha_limite || 'Sin fecha'}
                importancia={task.importancia}
                completada={task.completada}
                hasSubtasks={task.tiene_subtareas}
                subtaskCount={task.subtareas_count || 0}
                isDecomposing={task.descomponiendo}
                estimatedMin={task.tiempo_total_estimado_min}
                aiSuggestion={task.sugerencia_ia}
                onToggle={() => toggleTask(task.id)}
                onLongPress={() => openEditModal(task)}
                onDecompose={() => decomposeTask(task.id)}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* Toast indicator when recording */}
      {isRecording && (
        <View style={styles.recordingToast}>
          <Text style={styles.recordingText}>🎙️ Escuchando... suelta para enviar</Text>
        </View>
      )}

      {/* Dual FAB: Mic + Text */}
      <View style={styles.fabRow}>
        {/* Mic FAB */}
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <Pressable
            style={[styles.fabMic, isRecording && styles.fabRecording]}
            onPressIn={startRecording}
            onPressOut={stopRecording}
          >
            <Text style={styles.fabMicIcon}>{isRecording ? '⏹️' : '🎙️'}</Text>
          </Pressable>
        </Animated.View>

        {/* Text FAB */}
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

      {/* ── Add Task Modal ── */}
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
              {/* Handle bar */}
              <View style={styles.modalHandle} />

              {/* Type toggle */}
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

              {/* AI Suggestion banner */}
              {aiSuggestion && (
                <View style={styles.aiSuggestionBanner}>
                  <Text style={styles.aiSuggestionText}>🧠 {aiSuggestion}</Text>
                </View>
              )}

              {/* Date & Time row */}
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
                {editingTaskId && (
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 0.5, backgroundColor: 'rgba(255, 107, 129, 0.1)' }]} onPress={deleteActiveTask}>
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
                  <Text style={styles.modalSaveText}>{editingTaskId ? 'Guardar Cambios' : newTaskType === 'evento' ? 'Agendar 📅' : 'Crear ✓'}</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalHint}>
                🎙️ Usa el botón de micrófono para agregar por voz
              </Text>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  headerTitle: {
    fontSize: FontSize.hero,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  headerDate: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
    marginTop: 2,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: 100,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xxl,
    gap: Spacing.md,
  },
  progressBar: {
    flex: 1,
    height: 4,
    backgroundColor: Colors.surfaceLight,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.full,
  },
  progressText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  section: {
    marginBottom: Spacing.xxl,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  sectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.danger,
  },
  sectionTitle: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  sectionTitleDanger: {
    fontSize: FontSize.lg,
    fontWeight: '600',
    color: Colors.danger,
  },
  badge: {
    backgroundColor: Colors.danger,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  badgeText: {
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.sm,
    paddingVertical: Spacing.lg,
    paddingRight: Spacing.lg,
    overflow: 'hidden',
  },
  taskCardOverdue: {
    backgroundColor: 'rgba(255, 71, 87, 0.08)',
  },
  taskCardPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  taskBorderLeft: {
    width: 3,
    height: '100%',
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderTopLeftRadius: BorderRadius.lg,
    borderBottomLeftRadius: BorderRadius.lg,
  },
  checkbox: {
    marginLeft: Spacing.lg,
    marginRight: Spacing.md,
  },
  checkboxInner: {
    width: 22,
    height: 22,
    borderRadius: BorderRadius.full,
    borderWidth: 2,
    borderColor: Colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  checkmark: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  taskContent: {
    flex: 1,
  },
  taskTitle: {
    fontSize: FontSize.md,
    fontWeight: '500',
    color: Colors.textPrimary,
    marginBottom: 3,
  },
  taskTitleCompleted: {
    textDecorationLine: 'line-through',
    color: Colors.textMuted,
  },
  taskTime: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
  },
  importanceIcon: {
    fontSize: 16,
    marginLeft: Spacing.sm,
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
  fabRecording: {
    backgroundColor: Colors.danger,
    shadowColor: Colors.danger,
    transform: [{ scale: 1.1 }],
  },
  fabIcon: {
    fontSize: 28,
    color: Colors.textPrimary,
    fontWeight: '300',
    marginTop: -2,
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
  // ── Welcome Card ──
  welcomeCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.xl,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
  },
  welcomeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  welcomeEmoji: {
    fontSize: 20,
    marginRight: Spacing.sm,
  },
  welcomeLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.primaryLight,
    flex: 1,
  },
  welcomeClose: {
    padding: Spacing.xs,
  },
  welcomeCloseText: {
    fontSize: 14,
    color: Colors.textMuted,
  },
  welcomeText: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    lineHeight: 20,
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
  modalTitle: {
    fontSize: FontSize.xxl,
    fontWeight: '700',
    color: Colors.textPrimary,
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
  // ── Branch Banner ──
  activeBranchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderLeftWidth: 3,
  },
  activeBranchText: {
    fontSize: FontSize.sm,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  clearBranchText: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
    paddingLeft: Spacing.sm,
  },
  // ── Timer Preview ──
  timerPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderLeftWidth: 3,
    gap: Spacing.sm,
  },
  timerPreviewEmoji: { fontSize: 18 },
  timerPreviewName: { fontSize: FontSize.xs, color: Colors.textSecondary },
  timerPreviewTime: { fontSize: FontSize.lg, fontWeight: '700', fontVariant: ['tabular-nums'] as any },
  timerStopMini: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // ── Empty Day ──
  emptyDayCard: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.xl,
  },
  emptyDayIcon: { fontSize: 32, marginBottom: Spacing.sm },
  emptyDayText: { fontSize: FontSize.md, color: Colors.textMuted, textAlign: 'center' },
  // ── Task AI badges ──
  estimateBadge: {
    fontSize: FontSize.xs,
    color: Colors.secondary,
    backgroundColor: 'rgba(0, 210, 255, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
  },
  subtaskBadge: {
    fontSize: FontSize.xs,
    color: Colors.primaryLight,
    backgroundColor: 'rgba(108, 92, 231, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
  },
  decomposingBadge: {
    fontSize: FontSize.xs,
    color: Colors.warning,
    backgroundColor: 'rgba(255, 165, 2, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
  },
  aiSuggestionTag: {
    fontSize: FontSize.xs,
    color: Colors.primaryLight,
    marginTop: 3,
    fontStyle: 'italic',
  },
});
