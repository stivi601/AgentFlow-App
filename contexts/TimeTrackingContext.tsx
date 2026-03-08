import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import {
    collection, addDoc, updateDoc, doc, serverTimestamp,
    query, where, onSnapshot, orderBy, Timestamp,
} from 'firebase/firestore';
import { db, auth } from '@/config/firebase';
import { useBranches } from './BranchContext';

// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

export interface TimeSession {
    id: string;
    user_id: string;
    rama_id: string;
    rama_nombre: string;
    rama_emoji: string;
    inicio: Date;
    fin: Date | null;
    duracion_min: number;
    descripcion: string;
    interrumpida: boolean;
    created_at: any;
}

interface TimeTrackingContextType {
    activeSession: {
        rama_id: string;
        rama_nombre: string;
        rama_emoji: string;
        rama_color: string;
        startTime: Date;
        elapsedSeconds: number;
    } | null;
    sessions: TimeSession[];
    isTracking: boolean;
    startTracking: (ramaId: string, ramaNombre: string, ramaEmoji: string, ramaColor: string) => void;
    stopTracking: (description?: string) => Promise<void>;
    pauseForInterruption: (note: string) => Promise<void>;
    getTodayMinutes: (ramaId?: string) => number;
    getWeekMinutes: (ramaId?: string) => number;
}

const TimeTrackingContext = createContext<TimeTrackingContextType>({
    activeSession: null,
    sessions: [],
    isTracking: false,
    startTracking: () => { },
    stopTracking: async () => { },
    pauseForInterruption: async () => { },
    getTodayMinutes: () => 0,
    getWeekMinutes: () => 0,
});

export const useTimeTracking = () => useContext(TimeTrackingContext);

// ────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────

function getStartOfDay(d = new Date()) {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
}

function getStartOfWeek(d = new Date()) {
    const copy = new Date(d);
    const day = copy.getDay();
    const diff = day === 0 ? 6 : day - 1; // Monday = start
    copy.setDate(copy.getDate() - diff);
    copy.setHours(0, 0, 0, 0);
    return copy;
}

// ────────────────────────────────────────────────────────
// Provider
// ────────────────────────────────────────────────────────

export function TimeTrackingProvider({ children }: { children: ReactNode }) {
    const [activeSession, setActiveSession] = useState<TimeTrackingContextType['activeSession']>(null);
    const [sessions, setSessions] = useState<TimeSession[]>([]);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const isTracking = activeSession !== null;

    // Tick the timer every second
    useEffect(() => {
        if (activeSession) {
            timerRef.current = setInterval(() => {
                setActiveSession((prev) => {
                    if (!prev) return null;
                    const elapsed = Math.floor((Date.now() - prev.startTime.getTime()) / 1000);
                    return { ...prev, elapsedSeconds: elapsed };
                });
            }, 1000);
        }
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [activeSession?.rama_id, activeSession?.startTime]);

    // Fetch recent sessions
    useEffect(() => {
        const user = auth.currentUser;
        if (!user) return;

        const weekStart = getStartOfWeek();
        const q = query(
            collection(db, 'sesiones_tiempo'),
            where('user_id', '==', user.uid),
            where('inicio', '>=', Timestamp.fromDate(weekStart)),
            orderBy('inicio', 'desc')
        );

        const unsub = onSnapshot(q, (snap) => {
            const docs = snap.docs.map((d) => {
                const data = d.data();
                return {
                    id: d.id,
                    ...data,
                    inicio: data.inicio?.toDate?.() || new Date(),
                    fin: data.fin?.toDate?.() || null,
                } as TimeSession;
            });
            setSessions(docs);
        });

        return unsub;
    }, []);

    const startTracking = useCallback(
        (ramaId: string, ramaNombre: string, ramaEmoji: string, ramaColor: string) => {
            // If already tracking the same branch, do nothing
            if (activeSession?.rama_id === ramaId) return;

            // If tracking a different branch, stop it first
            if (activeSession) {
                stopTracking('Cambió de rama automáticamente');
            }

            setActiveSession({
                rama_id: ramaId,
                rama_nombre: ramaNombre,
                rama_emoji: ramaEmoji,
                rama_color: ramaColor,
                startTime: new Date(),
                elapsedSeconds: 0,
            });
        },
        [activeSession]
    );

    const stopTracking = useCallback(
        async (description?: string) => {
            if (!activeSession || !auth.currentUser) return;

            const fin = new Date();
            const duracion = Math.round((fin.getTime() - activeSession.startTime.getTime()) / 60000);

            // Don't save sessions shorter than 1 minute
            if (duracion >= 1) {
                try {
                    await addDoc(collection(db, 'sesiones_tiempo'), {
                        user_id: auth.currentUser.uid,
                        rama_id: activeSession.rama_id,
                        rama_nombre: activeSession.rama_nombre,
                        rama_emoji: activeSession.rama_emoji,
                        inicio: Timestamp.fromDate(activeSession.startTime),
                        fin: Timestamp.fromDate(fin),
                        duracion_min: duracion,
                        descripcion: description || '',
                        interrumpida: false,
                        created_at: serverTimestamp(),
                    });
                } catch (e) {
                    console.error('Error saving time session:', e);
                }
            }

            if (timerRef.current) clearInterval(timerRef.current);
            setActiveSession(null);
        },
        [activeSession]
    );

    const pauseForInterruption = useCallback(
        async (note: string) => {
            if (!activeSession || !auth.currentUser) return;

            const fin = new Date();
            const duracion = Math.round((fin.getTime() - activeSession.startTime.getTime()) / 60000);

            if (duracion >= 1) {
                try {
                    await addDoc(collection(db, 'sesiones_tiempo'), {
                        user_id: auth.currentUser.uid,
                        rama_id: activeSession.rama_id,
                        rama_nombre: activeSession.rama_nombre,
                        rama_emoji: activeSession.rama_emoji,
                        inicio: Timestamp.fromDate(activeSession.startTime),
                        fin: Timestamp.fromDate(fin),
                        duracion_min: duracion,
                        descripcion: `⚡ Interrupción: ${note}`,
                        interrumpida: true,
                        created_at: serverTimestamp(),
                    });
                } catch (e) {
                    console.error('Error saving interrupted session:', e);
                }
            }

            if (timerRef.current) clearInterval(timerRef.current);
            setActiveSession(null);
        },
        [activeSession]
    );

    const getTodayMinutes = useCallback(
        (ramaId?: string) => {
            const todayStart = getStartOfDay();
            return sessions
                .filter((s) => {
                    const match = ramaId ? s.rama_id === ramaId : true;
                    return match && s.inicio >= todayStart && s.fin;
                })
                .reduce((acc, s) => acc + s.duracion_min, 0);
        },
        [sessions]
    );

    const getWeekMinutes = useCallback(
        (ramaId?: string) => {
            return sessions
                .filter((s) => {
                    const match = ramaId ? s.rama_id === ramaId : true;
                    return match && s.fin;
                })
                .reduce((acc, s) => acc + s.duracion_min, 0);
        },
        [sessions]
    );

    return (
        <TimeTrackingContext.Provider
            value={{
                activeSession,
                sessions,
                isTracking,
                startTracking,
                stopTracking,
                pauseForInterruption,
                getTodayMinutes,
                getWeekMinutes,
            }}
        >
            {children}
        </TimeTrackingContext.Provider>
    );
}
