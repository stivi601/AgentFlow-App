import React, { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import {
    collection, query, where, onSnapshot, orderBy, addDoc,
    updateDoc, deleteDoc, doc, serverTimestamp, getDocs,
} from 'firebase/firestore';
import { db, auth } from '@/config/firebase';

// ────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────

export interface Branch {
    id: string;
    nombre: string;
    emoji: string;
    color: string;
    parent_id: string | null;
    orden: number;
    activa: boolean;
    total_tareas: number;
    tareas_completadas: number;
    created_at: any;
}

interface BranchContextType {
    branches: Branch[];
    activeBranch: Branch | null;
    setActiveBranch: (branch: Branch | null) => void;
    addBranch: (data: Partial<Branch>) => Promise<string | null>;
    updateBranch: (id: string, data: Partial<Branch>) => Promise<void>;
    deleteBranch: (id: string) => Promise<void>;
    getRootBranches: () => Branch[];
    getChildBranches: (parentId: string) => Branch[];
    loading: boolean;
}

const BranchContext = createContext<BranchContextType>({
    branches: [],
    activeBranch: null,
    setActiveBranch: () => { },
    addBranch: async () => null,
    updateBranch: async () => { },
    deleteBranch: async () => { },
    getRootBranches: () => [],
    getChildBranches: () => [],
    loading: true,
});

export const useBranches = () => useContext(BranchContext);

// ────────────────────────────────────────────────────────
// Default branches (seeded on first use)
// ────────────────────────────────────────────────────────

const DEFAULT_BRANCHES = [
    { nombre: 'Trabajo', emoji: '💼', color: '#6C5CE7', orden: 0 },
    { nombre: 'Personal', emoji: '🏠', color: '#2ED573', orden: 1 },
    { nombre: 'Salud', emoji: '💪', color: '#FF6B2C', orden: 2 },
];

// ────────────────────────────────────────────────────────
// Provider
// ────────────────────────────────────────────────────────

export function BranchProvider({ children }: { children: ReactNode }) {
    const [branches, setBranches] = useState<Branch[]>([]);
    const [activeBranch, setActiveBranch] = useState<Branch | null>(null);
    const [loading, setLoading] = useState(true);

    // Real-time listener
    useEffect(() => {
        const user = auth.currentUser;
        if (!user) {
            setLoading(false);
            return;
        }

        const q = query(
            collection(db, 'ramas'),
            where('user_id', '==', user.uid),
            orderBy('orden', 'asc')
        );

        const unsub = onSnapshot(q, async (snap) => {
            const docs = snap.docs.map((d) => ({
                id: d.id,
                ...d.data(),
            })) as Branch[];

            // Seed default branches if empty
            if (docs.length === 0) {
                for (const def of DEFAULT_BRANCHES) {
                    await addDoc(collection(db, 'ramas'), {
                        user_id: user.uid,
                        ...def,
                        parent_id: null,
                        activa: true,
                        total_tareas: 0,
                        tareas_completadas: 0,
                        created_at: serverTimestamp(),
                    });
                }
                // The onSnapshot will fire again with seeded docs
                return;
            }

            setBranches(docs);
            setLoading(false);
        }, (err) => {
            console.error('Error loading branches:', err);
            setLoading(false);
        });

        return unsub;
    }, []);

    const addBranch = useCallback(async (data: Partial<Branch>) => {
        const user = auth.currentUser;
        if (!user) return null;

        const docRef = await addDoc(collection(db, 'ramas'), {
            user_id: user.uid,
            nombre: data.nombre || 'Nueva Rama',
            emoji: data.emoji || '📁',
            color: data.color || '#6C5CE7',
            parent_id: data.parent_id || null,
            orden: data.orden ?? branches.length,
            activa: true,
            total_tareas: 0,
            tareas_completadas: 0,
            created_at: serverTimestamp(),
        });

        return docRef.id;
    }, [branches.length]);

    const updateBranch = useCallback(async (id: string, data: Partial<Branch>) => {
        await updateDoc(doc(db, 'ramas', id), data);
    }, []);

    const deleteBranch = useCallback(async (id: string) => {
        await deleteDoc(doc(db, 'ramas', id));
        if (activeBranch?.id === id) setActiveBranch(null);
    }, [activeBranch]);

    const getRootBranches = useCallback(() => {
        return branches.filter((b) => !b.parent_id);
    }, [branches]);

    const getChildBranches = useCallback((parentId: string) => {
        return branches.filter((b) => b.parent_id === parentId);
    }, [branches]);

    return (
        <BranchContext.Provider value={{
            branches, activeBranch, setActiveBranch,
            addBranch, updateBranch, deleteBranch,
            getRootBranches, getChildBranches, loading,
        }}>
            {children}
        </BranchContext.Provider>
    );
}
