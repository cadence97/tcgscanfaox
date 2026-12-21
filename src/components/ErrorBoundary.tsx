import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../store';

/** Last line of defence for the test build: a crash shows this instead of a white screen. */
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  componentDidCatch(err: Error, info: any) {
    console.warn('TCGScanFaox crashed:', err, info?.componentStack);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: '#0D0A07', alignItems: 'center', justifyContent: 'center', padding: 30 }}>
        <Text style={{ color: '#ECDDBF', fontSize: 22, fontWeight: '700', marginBottom: 8 }}>Something broke.</Text>
        <Text style={{ color: '#A8936F', textAlign: 'center', marginBottom: 6 }}>Something went wrong. Your collections are saved on the phone.</Text>
        <Text style={{ color: '#6E5E46', fontSize: 12, textAlign: 'center', marginBottom: 20 }}>{String(this.state.err.message).slice(0, 200)}</Text>
        <Pressable onPress={() => this.setState({ err: null })} style={{ borderWidth: 1, borderColor: '#D1A651', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 4, marginBottom: 12 }}>
          <Text style={{ color: '#D1A651', fontWeight: '700' }}>TRY AGAIN</Text>
        </Pressable>
        <Pressable onPress={() => { useStore.getState().clearSession(); this.setState({ err: null }); }}>
          <Text style={{ color: '#6E5E46', fontSize: 12 }}>Clear the current pile and retry</Text>
        </Pressable>
      </View>
    );
  }
}
