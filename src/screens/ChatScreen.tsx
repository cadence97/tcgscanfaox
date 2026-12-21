import React, { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useStore } from '../store';
import { ask } from '../services/ai';
import { uid } from '../services/scryfall';
import { alpha, F, money, useTheme } from '../theme';
import CardArt from '../components/CardArt';
import { Rune } from '../components/Runes';
import { EyeIcon } from '../components/MagicIcons';
import { ScreenHeader, Txt } from '../components/ui';

const ASKS = ['What does [[Rhystic Study]] actually do?', "What's my most valuable card?", 'Is [[Sol Ring]] legal in Modern?', 'How much is my collection worth?'];

export default function ChatScreen() {
  const t = useTheme();
  const chat = useStore((s) => s.chat);
  const push = useStore((s) => s.pushChat);
  const clear = useStore((s) => s.clearChat);
  const mode = useStore((s) => (s.settings.aiEndpoint.trim() ? 'worker' : s.settings.geminiKey.trim() ? 'gemini' : 'offline'));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef<FlatList>(null);

  const send = async (q = text) => {
    const msg = q.trim();
    if (!msg || busy) return;
    setText('');
    const history = useStore.getState().chat;
    push({ id: uid(), role: 'user', text: msg });
    setBusy(true);
    try {
      const r = await ask(msg, history);
      push({ id: uid(), role: 'assistant', text: r.text, card: r.card });
    } finally {
      setBusy(false);
    }
  };

  const status = mode === 'offline' ? 'Ask AI about any card. Card lookups only until you add a free key in Profile.' : mode === 'gemini' ? 'Ask AI about any card · Gemini (test key)' : 'Ask AI about any card · your AI server';

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader
        title="Ask AI"
        flavor={status}
        right={
          chat.length ? (
            <Pressable onPress={clear} hitSlop={10}>
              <Txt v="label">CLEAR</Txt>
            </Pressable>
          ) : null
        }
      />
      <FlatList
        ref={list}
        data={chat}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 14, gap: 10, flexGrow: 1 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 }}>
            <EyeIcon size={58} color={t.accent} glow={t.accent} on />
            <Txt v="title" style={{ marginTop: 12, fontSize: 20 }}>
              Ask about any card
            </Txt>
            <Txt v="flavor" style={{ textAlign: 'center', marginTop: 4, marginBottom: 18 }}>
              Put card names in [[double brackets]] so I fetch the real text and price.
            </Txt>
            {ASKS.map((a) => (
              <Pressable key={a} onPress={() => send(a)} style={[s.ask, { borderColor: t.line }]}>
                <Txt>{a}</Txt>
              </Pressable>
            ))}
          </View>
        }
        renderItem={({ item }) =>
          item.role === 'user' ? (
            <View style={[s.user, { backgroundColor: alpha(t.accent, 0.16), borderColor: alpha(t.accent, 0.5) }]}>
              <Txt>{item.text}</Txt>
            </View>
          ) : (
            <View style={[s.bot, { borderColor: t.line, backgroundColor: t.panel }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <EyeIcon size={16} color={t.accent} />
                <Txt v="label" color={t.accent}>
                  ORACLE
                </Txt>
              </View>
              {item.card && (
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'center' }}>
                  <CardArt card={item.card} width={68} zoomable />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyBold">{item.card.name}</Txt>
                    <Txt v="num" color={t.value} style={{ marginTop: 2 }}>
                      {money(item.card.priceNonfoil)}
                    </Txt>
                    <Txt v="small">foil {money(item.card.priceFoil)}</Txt>
                  </View>
                </View>
              )}
              <Txt style={{ lineHeight: 21 }}>{item.text}</Txt>
            </View>
          )
        }
        ListFooterComponent={
          busy ? (
            <Txt v="flavor" style={{ padding: 6 }}>
              Thinking…
            </Txt>
          ) : undefined
        }
      />
      <View style={[s.inputRow, { borderColor: t.line, backgroundColor: t.panel }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Ask about a card, rule or deck…"
          placeholderTextColor={t.dim}
          style={[s.input, { color: t.ink, borderColor: t.line, backgroundColor: t.bg, fontFamily: F.body }]}
          onSubmitEditing={() => send()}
          returnKeyType="send"
        />
        <Pressable onPress={() => send()} style={[s.send, { borderColor: t.accent, opacity: !text.trim() || busy ? 0.4 : 1 }]}>
          <Rune name="tiwaz" size={20} color={t.accent} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  ask: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 4, marginBottom: 8, alignSelf: 'stretch' },
  user: { alignSelf: 'flex-end', maxWidth: '84%', padding: 11, borderRadius: 4, borderWidth: 1 },
  bot: { alignSelf: 'flex-start', maxWidth: '92%', padding: 12, borderRadius: 4, borderWidth: 1 },
  inputRow: { flexDirection: 'row', padding: 10, gap: 8, borderTopWidth: 1 },
  input: { flex: 1, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, fontSize: 15 },
  send: { width: 44, height: 44, borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
