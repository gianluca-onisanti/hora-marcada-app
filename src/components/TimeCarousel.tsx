/**
 * Os horários do despertador numa roleta: o do centro é grande, os vizinhos aparecem
 * nas bordas, menores, apagados e girados, e arrastar para o lado passa de um para
 * outro. O "x" do horário do centro apaga ele; o relógio com "+" no canto adiciona um.
 * Nenhum dos dois ocupa espaço: ficam por cima.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { IconButton, useTheme } from 'react-native-paper';
import { TimePickerModal } from 'react-native-paper-dates';

import { formatTime, type Time } from '../core/drafts';
import { LOCALE } from './fields';

const NATIVE = Platform.OS !== 'web';
const ITEM_HEIGHT = 112;

type Props = {
  times: Time[];
  onChange: (times: Time[]) => void;
  max: number;
};

export function TimeCarousel({ times, onChange, max }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const item = Math.round(width * 0.56);
  const sidePadding = (width - item) / 2;

  const scroll = useRef<FlatList<Time>>(null);
  const [scrollX] = useState(() => new Animated.Value(0));
  // Entrada e saída de um horário (apagar, adicionar): 1 = no lugar, 0 = sumido.
  const [presence] = useState(() => new Animated.Value(1));
  const [animating, setAnimating] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const current = Math.min(active, times.length - 1);

  const scrollTo = (index: number, animated = true) =>
    scroll.current?.scrollToOffset({ offset: index * item, animated });

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: NATIVE,
  });

  // Acompanha a rolagem: qual horário está no centro e, quando ela para, o encaixe.
  // Nunca fica no meio do caminho: passou da metade, vai para o próximo; senão, volta.
  // O snapToInterval já faz isso no Android; isto garante o mesmo em qualquer caso,
  // inclusive na web.
  useEffect(() => {
    const count = times.length;
    const nearest = (x: number) => Math.max(0, Math.min(count - 1, Math.round(x / item)));
    let settle: ReturnType<typeof setTimeout> | null = null;
    const id = scrollX.addListener(({ value: x }) => {
      setActive(nearest(x));
      if (settle) clearTimeout(settle);
      settle = setTimeout(() => {
        const target = nearest(x) * item;
        if (Math.abs(target - x) > 1) scroll.current?.scrollToOffset({ offset: target, animated: true });
      }, 140);
    });
    return () => {
      scrollX.removeListener(id);
      if (settle) clearTimeout(settle);
    };
  }, [scrollX, item, times.length]);

  // O horário em `index` começa sumido e entra com mola (depois de o estado mudar).
  const springIn = () =>
    Animated.spring(presence, { toValue: 1, useNativeDriver: NATIVE, friction: 6, tension: 70 }).start(() =>
      setAnimating(null),
    );

  const remove = (index: number) => {
    setAnimating(index);
    Animated.timing(presence, { toValue: 0, duration: 220, useNativeDriver: NATIVE }).start(() => {
      const next = times.filter((_, i) => i !== index);
      const landing = Math.min(index, next.length - 1);
      // Quem cai no centro já entra sumido: nada pisca entre a saída e a entrada.
      setAnimating(landing);
      setActive(landing);
      onChange(next);
      requestAnimationFrame(() => {
        scrollTo(landing, false);
        springIn();
      });
    });
  };

  const add = () => {
    const last = times[times.length - 1] ?? { hour: 7, minute: 0 };
    const index = times.length;
    presence.setValue(0);
    setAnimating(index);
    onChange([...times, { hour: (last.hour + 1) % 24, minute: last.minute }]);
    requestAnimationFrame(() => {
      scrollTo(index);
      springIn();
    });
  };

  return (
    <View style={styles.root}>
      <Animated.FlatList
        ref={scroll}
        data={times}
        keyExtractor={(_, index) => String(index)}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEnabled={times.length > 1}
        snapToInterval={item}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: sidePadding }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        getItemLayout={(_, index) => ({ length: item, offset: item * index, index })}
        renderItem={({ item: time, index }) => {
          const range = [(index - 1) * item, index * item, (index + 1) * item];
          const near = [(index - 0.5) * item, index * item, (index + 0.5) * item];
          const isCurrent = index === current;
          return (
            <Animated.View
              style={[
                { width: item, height: ITEM_HEIGHT },
                styles.item,
                {
                  opacity: scrollX.interpolate({ inputRange: range, outputRange: [0.3, 1, 0.3], extrapolate: 'clamp' }),
                  transform: [
                    { perspective: 700 },
                    // Os vizinhos chegam para perto do centro: a roleta fica à vista.
                    {
                      translateX: scrollX.interpolate({
                        inputRange: range,
                        outputRange: [-item * 0.3, 0, item * 0.3],
                        extrapolate: 'clamp',
                      }),
                    },
                    {
                      rotateY: scrollX.interpolate({
                        inputRange: range,
                        outputRange: ['48deg', '0deg', '-48deg'],
                        extrapolate: 'clamp',
                      }),
                    },
                    { scale: scrollX.interpolate({ inputRange: range, outputRange: [0.6, 1, 0.6], extrapolate: 'clamp' }) },
                  ],
                },
              ]}
            >
              <Animated.View
                style={[
                  styles.fill,
                  animating === index && {
                    opacity: presence,
                    transform: [
                      { scale: presence.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
                      { translateY: presence.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
                    ],
                  },
                ]}
              >
                <Pressable
                  onPress={() => (isCurrent ? setEditing(index) : scrollTo(index))}
                  accessibilityRole="button"
                  accessibilityLabel={`Horário ${index + 1} de ${times.length}: ${formatTime(time)}`}
                  accessibilityHint={isCurrent ? 'Toque para mudar o horário' : 'Toque para ir até ele'}
                  style={styles.fill}
                >
                  <Animated.Text style={[styles.time, { color: theme.colors.onSurface }]}>
                    {formatTime(time)}
                  </Animated.Text>
                </Pressable>

                {times.length > 1 ? (
                  <Animated.View
                    style={[
                      styles.remove,
                      {
                        opacity: scrollX.interpolate({ inputRange: near, outputRange: [0, 1, 0], extrapolate: 'clamp' }),
                        pointerEvents: isCurrent ? 'auto' : 'none',
                      },
                    ]}
                  >
                    <IconButton
                      icon="close"
                      size={18}
                      mode="contained-tonal"
                      accessibilityLabel={`Apagar o horário ${formatTime(time)}`}
                      onPress={() => remove(index)}
                    />
                  </Animated.View>
                ) : null}
              </Animated.View>
            </Animated.View>
          );
        }}
      />

      {times.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {times.map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                index === current
                  ? { width: 18, backgroundColor: theme.colors.primary }
                  : { backgroundColor: theme.colors.outlineVariant },
              ]}
            />
          ))}
        </View>
      ) : null}

      {times.length < max ? (
        <IconButton
          icon="more-time"
          size={24}
          iconColor={theme.colors.primary}
          style={styles.add}
          accessibilityLabel="Adicionar horário"
          onPress={add}
        />
      ) : null}

      {editing !== null && times[editing] ? (
        <TimePickerModal
          visible
          locale={LOCALE}
          use24HourClock
          hours={times[editing].hour}
          minutes={times[editing].minute}
          label="Horário"
          cancelLabel="Cancelar"
          confirmLabel="OK"
          onDismiss={() => setEditing(null)}
          onConfirm={({ hours, minutes }) => {
            onChange(times.map((t, i) => (i === editing ? { hour: hours, minute: minutes } : t)));
            setEditing(null);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingTop: 16, paddingBottom: 4 },
  item: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  time: { fontSize: 80, lineHeight: 96, fontWeight: '400', fontVariant: ['tabular-nums'] },
  remove: { position: 'absolute', top: -6, right: -6 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, height: 6, marginTop: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  add: { position: 'absolute', top: 0, right: 4, margin: 0 },
});
