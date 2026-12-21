import { create } from 'zustand';
import { ScannedCard } from '../types';

/** Tiny global so any card thumbnail anywhere can open the full-size viewer. */
export const useViewer = create<{ card: ScannedCard | null }>(() => ({ card: null }));
export const openViewer = (card: ScannedCard) => useViewer.setState({ card });
export const closeViewer = () => useViewer.setState({ card: null });
