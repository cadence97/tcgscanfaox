import React, { useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../store';
import { dayKey, questsFor, streakMult } from '../services/quests';
import { buzz } from '../services/haptics';
import { play } from '../services/sfx';
import { alpha, useTheme } from '../theme';
import { Btn, Panel, Sheet, Txt } from './ui';
import { Rune } from './Runes';
import Confetti from './Confetti';

function untilMidnight() {
  const n = new Date();
  const m = new Date(n);
  m.setHours(24, 0, 0, 0);
  const mins = Math.max(0, Math.round((m.getTime() - n.getTime()) / 60000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

/** Today's three quests + the streak. */
export default function QuestSheet({ visible, onClose, onClaimed }: { visible: boolean; onClose: () => void; onClaimed: (msg: string) => void }) {
  const t = useTheme();
  const daily = useStore((s) => s.daily);
  const streak = useStore((s) => s.streak);
  const claim = useStore((s) => s.claimQuest);
  const [burst, setBurst] = useState(0);

  const today = dayKey();
  const counts = daily.day === today ? daily.counts : { scans: 0, drops: 0, foils: 0, files: 0, fixes: 0, value: 0 };
  const claimed = daily.day === today ? daily.claimed : [];
  const quests = questsFor(today);
  const alive = streak.lastDay === today;
  const mult = streakMult(streak.count);

  return (
    <Sheet visible={visible} onClose={onClose} title="Today's quests">
      <Txt v="flavor" style={{ marginTop: -8, marginBottom: 14 }}>
        Fresh ones in {untilMidnight()}. Scan at least one card a day to keep the streak lit.
      </Txt>

      {/* streak */}
      <Panel wrap={{ marginBottom: 14 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Rune name="kenaz" size={34} color={alive ? t.accent : t.dim} glow={alive ? t.accent : undefined} weight={2.6} />
        <View style={{ flex: 1 }}>
          <Txt v="title">
            {streak.count} day{streak.count === 1 ? '' : 's'} {alive ? 'and counting' : streak.count ? '(scan today to keep it)' : ''}
          </Txt>
          <View style={{ flexDirection: 'row', gap: 5, marginTop: 6 }}>
            {Array.from({ length: 7 }, (_, i) => (
              <View key={i} style={{ width: 10, height: 10, transform: [{ rotate: '45deg' }], borderWidth: 1, borderColor: t.accent, backgroundColor: i < Math.min(streak.count, 7) ? t.accent : 'transparent' }} />
            ))}
          </View>
          <Txt v="small" style={{ marginTop: 6 }}>
            Quest XP +{Math.round((mult - 1) * 100)}% · best streak {streak.best}
          </Txt>
        </View>
      </Panel>

      {quests.map((q) => {
        const have = Math.min(q.goal, counts[q.stat]);
        const done = have >= q.goal;
        const got = claimed.includes(q.id);
        const shown = q.stat === 'value' ? `$${have.toFixed(2)} / $${q.goal}` : `${Math.floor(have)} / ${q.goal}`;
        return (
          <View key={q.id} style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: t.line, opacity: got ? 0.55 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Txt v="bodyBold">{q.title}</Txt>
                <Txt v="flavor" style={{ fontSize: 13 }}>
                  {q.flavor}
                </Txt>
              </View>
              {got ? (
                <Txt v="label" color={t.good}>
                  CLAIMED
                </Txt>
              ) : done ? (
                <Btn
                  title={`Claim ${Math.round(q.xp * mult)} XP`}
                  kind="gold"
                  onPress={() => {
                    const xp = claim(q.id);
                    if (xp) {
                      buzz('epic');
                      play('quest');
                      setBurst(Date.now());
                      onClaimed(`Quest done: +${xp} XP`);
                    }
                  }}
                />
              ) : (
                <Txt v="label" color={t.value}>
                  {q.xp} XP
                </Txt>
              )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <View style={{ flex: 1, height: 4, backgroundColor: t.line }}>
                <View style={{ height: 4, width: `${(have / q.goal) * 100}%`, backgroundColor: done ? t.good : alpha(t.accent, 0.9) }} />
              </View>
              <Txt v="small">{shown}</Txt>
            </View>
          </View>
        );
      })}
      {burst ? <Confetti key={burst} kind="starfall" t={t} onDone={() => setBurst(0)} /> : null}
    </Sheet>
  );
}
