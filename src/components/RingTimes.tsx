import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { formatTime } from '../core/drafts';
import type { AlarmRing } from '../db/schema';
import { palette } from '../theme';

type Props = {
  rings: readonly AlarmRing[];
  /** Índice (em `rings`) do próximo toque, que ganha o brilho. `null` = nenhum. */
  nextIndex: number | null;
  /** Despertador de evento: início e fim lado a lado, com rótulo. */
  event: boolean;
};

const BIG = { fontSize: 40, lineHeight: 48 };
const SMALL_GAP = 6;
/** Os dois menores empilhados, juntos e centralizados na altura do grande. */
const SMALL = { fontSize: 15, lineHeight: 18 };

/**
 * Os horários do card. Despertador comum: o primeiro grande e os outros pequenos,
 * empilhados ao lado. Evento: início – fim, cada um com o rótulo embaixo.
 */
export function RingTimes({ rings, nextIndex, event }: Props) {
  if (rings.length === 0) return null;
  return event ? (
    <EventTimes rings={rings} nextIndex={nextIndex} />
  ) : (
    <AlarmTimes rings={rings} nextIndex={nextIndex} />
  );
}

function AlarmTimes({ rings, nextIndex }: Omit<Props, 'event'>) {
  const [first, ...rest] = rings;
  return (
    <View style={styles.row}>
      <Time ring={first} size="big" next={nextIndex === 0} />
      {rest.length > 0 ? (
        <View style={styles.stack}>
          {rest.map((ring, i) => (
            <Time key={ring.id} ring={ring} size="small" next={nextIndex === i + 1} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function EventTimes({ rings, nextIndex }: Omit<Props, 'event'>) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {rings.map((ring, i) => {
        const next = nextIndex === i;
        const label = ring.role === 'event_end' ? `Fim${ring.dayOffset ? ' +1 dia' : ''}` : 'Início';
        return (
          <View key={ring.id} style={styles.eventRow}>
            {i > 0 ? <View style={[styles.dash, { backgroundColor: theme.colors.onSurfaceVariant }]} /> : null}
            <View style={styles.slot}>
              <Time ring={ring} size="big" next={next} bar={false} />
              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.outlineVariant },
                  next && [styles.dividerNext, styles.glowBar],
                ]}
              />
              <Text
                style={[styles.roleLabel, { color: next ? palette.purpleGlow : theme.colors.onSurfaceVariant }]}
              >
                {label.toUpperCase()}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Time({
  ring,
  size,
  next,
  bar = true,
}: {
  ring: AlarmRing;
  size: 'big' | 'small';
  next: boolean;
  /** Sublinhado brilhante do próximo. No evento quem brilha é o divisor. */
  bar?: boolean;
}) {
  const theme = useTheme();
  const base = size === 'big' ? BIG : SMALL;
  const color = next ? NEXT_TEXT : size === 'big' ? theme.colors.onSurface : theme.colors.onSurfaceVariant;
  return (
    <View>
      <Text style={[styles.time, base, { color }, next && styles.glowText]}>{formatTime(ring)}</Text>
      {next && bar ? <View style={[styles.underline, size === 'small' && styles.underlineSmall, styles.glowBar]} /> : null}
    </View>
  );
}

const NEXT_TEXT = '#F4F0FF';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  // A folga entre os dois é maior que o que o sublinhado desce: a barra não encosta no de baixo.
  stack: { height: BIG.lineHeight, justifyContent: 'center', gap: SMALL_GAP },
  eventRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  slot: { alignItems: 'center' },
  time: { fontWeight: '400', fontVariant: ['tabular-nums'] },
  glowText: { textShadowColor: palette.purpleGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 14 },
  // Sem ocupar espaço: fica na folga que a altura da linha deixa embaixo dos números.
  underline: { position: 'absolute', left: 1, right: 1, bottom: 1, height: 3, borderRadius: 2 },
  underlineSmall: { bottom: -1, height: 2 },
  glowBar: { backgroundColor: palette.purpleGlow, boxShadow: `0 0 8px ${palette.purpleGlow}` },
  dash: { width: 14, height: 2, borderRadius: 1, marginTop: BIG.lineHeight / 2 },
  divider: { alignSelf: 'stretch', height: 1, borderRadius: 1, marginTop: -5 },
  dividerNext: { height: 2 },
  roleLabel: { fontSize: 9, lineHeight: 12, fontWeight: '500', letterSpacing: 1.4, marginTop: 2 },
});
